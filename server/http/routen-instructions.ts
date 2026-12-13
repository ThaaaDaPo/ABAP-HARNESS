// HTTP-Schnittstelle für Instructions und Skills im Instructions-Ordner (E-30, E-58).
// Zugeordnet werden sie auf der Agenten-Seite; hier anzeigen, anlegen, bearbeiten, umbenennen und löschen.
// Umbenennen und Löschen ziehen die Zuordnung bei den Agenten mit. Dazu die Dateien im Skill (scripts/,
// references/, assets/ …) sowie Import und Export einzeln.
import path from "node:path";
import { Router, type Response } from "express";
import type { InstructionsUebersicht } from "../../gemeinsam/typen.ts";
import type { ChatDienst } from "../chat/chat-dienst.ts";
import { ersetzeZuordnung, holeAlleAgenten } from "../datenbank/agenten.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { Fehler } from "../fehler.ts";
import { exportiereSkill, importiere } from "../instructions/austausch.ts";
import * as ordner from "../instructions/instructions-ordner.ts";
import * as skillDateien from "../instructions/skill-dateien.ts";

/** Datei zum Herunterladen; der Name auch mit Umlauten (RFC 5987) */
function sendeDatei(antwort: Response, dateiname: string, daten: Buffer | string, typ: string): void {
  antwort.setHeader("Content-Type", typ);
  antwort.setHeader("Content-Disposition", `attachment; filename="${dateiname.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(dateiname)}`);
  antwort.send(daten);
}

function base64(wert: unknown): Buffer {
  if (typeof wert !== "string") throw new Fehler(400, "Inhalt der Datei fehlt.");
  return Buffer.from(wert, "base64");
}

export function routenInstructions(db: Datenbank, chat: ChatDienst, instructionsOrdner: string): Router {
  const router = Router();

  function uebersicht(): InstructionsUebersicht {
    let gefunden: ReturnType<typeof ordner.durchsuche>;
    try {
      gefunden = ordner.durchsuche(instructionsOrdner);
    } catch (fehler) {
      return { ordner: instructionsOrdner, fehler: (fehler as Error).message, instructions: [], skills: [] };
    }
    const agenten = holeAlleAgenten(db);
    const namen = (liste: (a: (typeof agenten)[number]) => string[], pfad: string) =>
      agenten.filter((a) => liste(a).includes(pfad)).map((a) => a.name);
    return {
      ordner: instructionsOrdner,
      fehler: null,
      instructions: gefunden.instructions.map((i) => ({ ...i, agenten: namen((a) => a.instructions, i.pfad) })),
      skills: gefunden.skills.map((s) => ({ ...s, agenten: namen((a) => a.skills, s.pfad) })),
    };
  }

  router.get("/", (_anfrage, antwort) => {
    antwort.json(uebersicht());
  });

  // Inhalt einer Datei (Pfad relativ zum Ordner, z. B. "abap.instructions.md" oder "review/SKILL.md")
  router.get("/datei", (anfrage, antwort) => {
    const pfad = String(anfrage.query.pfad ?? "");
    antwort.json({ pfad, inhalt: ordner.liesDatei(instructionsOrdner, pfad) });
  });

  // Speichern wirkt ab der nächsten Nachricht: Sitzungen werden mit dem neuen Inhalt fortgesetzt.
  router.put("/datei", async (anfrage, antwort) => {
    const pfad = String(anfrage.body?.pfad ?? "");
    const inhalt = anfrage.body?.inhalt;
    if (typeof inhalt !== "string") throw new Fehler(400, "Inhalt fehlt.");
    ordner.schreibeDatei(instructionsOrdner, pfad, inhalt);
    await chat.konfigurationGeaendert();
    antwort.json(uebersicht());
  });

  // Neue Instruction-Datei bzw. neuer Skill-Ordner; die Antwort nennt den Pfad zum Öffnen.
  router.post("/neu", (anfrage, antwort) => {
    const name = String(anfrage.body?.name ?? "").trim();
    const pfad =
      anfrage.body?.art === "skill"
        ? `${ordner.legeSkillAn(instructionsOrdner, name)}/SKILL.md`
        : ordner.legeInstructionAn(instructionsOrdner, name);
    antwort.status(201).json({ pfad, uebersicht: uebersicht() });
  });

  // Umbenennen: art "instruction" (pfad = Datei) oder "skill" (pfad = Ordner des Skills)
  router.post("/umbenennen", async (anfrage, antwort) => {
    const pfad = String(anfrage.body?.pfad ?? "");
    const name = String(anfrage.body?.name ?? "").trim();
    const skill = anfrage.body?.art === "skill";
    const neu = skill ? ordner.benenneSkillUm(instructionsOrdner, pfad, name) : ordner.benenneInstructionUm(instructionsOrdner, pfad, name);
    ersetzeZuordnung(db, skill ? "skills" : "instructions", pfad, neu);
    await chat.konfigurationGeaendert();
    antwort.json({ pfad: skill ? `${neu}/SKILL.md` : neu, uebersicht: uebersicht() });
  });

  router.post("/loeschen", async (anfrage, antwort) => {
    const pfad = String(anfrage.body?.pfad ?? "");
    const skill = anfrage.body?.art === "skill";
    if (skill) ordner.loescheSkill(instructionsOrdner, pfad);
    else ordner.loescheInstruction(instructionsOrdner, pfad);
    ersetzeZuordnung(db, skill ? "skills" : "instructions", pfad, null);
    await chat.konfigurationGeaendert();
    antwort.json(uebersicht());
  });

  // --- Dateien im Skill -------------------------------------------------------------------------
  // skill = Ordner des Skills wie in der Übersicht, datei = Pfad im Skill (z. B. scripts/pruefe.mjs)

  const imSkill = (anfrage: { query?: any; body?: any }) => ordner.skillOrdner(instructionsOrdner, String(anfrage.body?.skill ?? anfrage.query?.skill ?? ""));

  router.get("/skill/datei", (anfrage, antwort) => {
    antwort.json(skillDateien.liesSkillDatei(imSkill(anfrage), String(anfrage.query.datei ?? "")));
  });

  router.get("/skill/datei/herunterladen", (anfrage, antwort) => {
    const datei = String(anfrage.query.datei ?? "");
    const absolut = skillDateien.pfadImSkill(imSkill(anfrage), datei);
    antwort.download(absolut, path.basename(absolut));
  });

  // Textdatei speichern; mit neu: true nur anlegen (gibt es sie schon, kommt ein Fehler)
  router.put("/skill/datei", async (anfrage, antwort) => {
    const inhalt = anfrage.body?.inhalt;
    if (typeof inhalt !== "string") throw new Fehler(400, "Inhalt fehlt.");
    skillDateien.schreibeSkillText(imSkill(anfrage), String(anfrage.body?.datei ?? ""), inhalt, anfrage.body?.neu === true);
    await chat.konfigurationGeaendert();
    antwort.json(uebersicht());
  });

  // Hochladen in einen Ordner des Skills (leer = oben im Skill)
  router.post("/skill/hochladen", async (anfrage, antwort) => {
    const skill = imSkill(anfrage);
    const ziel = String(anfrage.body?.ordner ?? "").replace(/^\/+|\/+$/g, "");
    const dateien: { name: string; base64: string }[] = Array.isArray(anfrage.body?.dateien) ? anfrage.body.dateien : [];
    if (dateien.length === 0) throw new Fehler(400, "Keine Datei gewählt.");
    for (const d of dateien) {
      const name = String(d.name ?? "").split(/[\\/]/).pop() ?? "";
      skillDateien.legeSkillDateiAb(skill, ziel ? `${ziel}/${name}` : name, base64(d.base64), anfrage.body?.ersetzen === true);
    }
    await chat.konfigurationGeaendert();
    antwort.json(uebersicht());
  });

  router.post("/skill/ordner", (anfrage, antwort) => {
    skillDateien.legeSkillOrdnerAn(imSkill(anfrage), String(anfrage.body?.ordner ?? ""));
    antwort.json(uebersicht());
  });

  router.post("/skill/umbenennen", async (anfrage, antwort) => {
    const neu = skillDateien.benenneSkillDateiUm(imSkill(anfrage), String(anfrage.body?.alt ?? ""), String(anfrage.body?.neu ?? ""));
    await chat.konfigurationGeaendert();
    antwort.json({ datei: neu, uebersicht: uebersicht() });
  });

  router.post("/skill/loeschen", async (anfrage, antwort) => {
    skillDateien.loescheSkillDatei(imSkill(anfrage), String(anfrage.body?.datei ?? ""));
    await chat.konfigurationGeaendert();
    antwort.json(uebersicht());
  });

  // --- Import und Export --------------------------------------------------------------------------

  // Instruction als .md, Skill als ZIP mit seinem Ordner
  router.get("/export", (anfrage, antwort) => {
    const pfad = String(anfrage.query.pfad ?? "");
    if (anfrage.query.art === "skill") {
      const { dateiname, daten } = exportiereSkill(instructionsOrdner, pfad);
      sendeDatei(antwort, dateiname, daten, "application/zip");
      return;
    }
    sendeDatei(antwort, pfad.split("/").pop()!, ordner.liesDatei(instructionsOrdner, pfad), "text/markdown; charset=utf-8");
  });

  // Eine .md (Instruction), ein .zip/.skill (Skill) oder die Dateien eines Ordners (Skill, Pfade relativ).
  // Gibt es ihn schon, kommt { art: "konflikt" } zurück; mit ersetzen: true wird überschrieben.
  router.post("/import", async (anfrage, antwort) => {
    const dateien: { pfad: string; base64: string }[] = Array.isArray(anfrage.body?.dateien) ? anfrage.body.dateien : [];
    const ergebnis = importiere(
      instructionsOrdner,
      dateien.map((d) => ({ pfad: String(d.pfad ?? ""), daten: base64(d.base64) })),
      { ersetzen: anfrage.body?.ersetzen === true, ...(anfrage.body?.name ? { name: String(anfrage.body.name) } : {}) },
    );
    if (ergebnis.art === "importiert") await chat.konfigurationGeaendert();
    antwort.json({ ergebnis, uebersicht: uebersicht() });
  });

  return router;
}
