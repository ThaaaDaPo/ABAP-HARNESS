// HTTP-Schnittstelle für Agenten (Dateien *.agent.md, E-145) und ihre Regeln je Tool.
// Jede Änderung meldet der Chat-Dienst weiter: Sitzungen ohne Lauf werden mit der neuen
// Konfiguration fortgesetzt, laufende vor ihrem nächsten Lauf.
import { Router } from "express";
import { importiereAgent, exportiereAgent } from "../agenten/agenten-austausch.ts";
import * as dienst from "../agenten/agenten-dienst.ts";
import * as agenten from "../agenten/agenten-ordner.ts";
import { istRegel } from "../agenten/tool-regeln.ts";
import type { ChatDienst } from "../chat/chat-dienst.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import type { Einstellungen } from "../einstellungen.ts";
import { Fehler } from "../fehler.ts";
import { durchsuche } from "../instructions/instructions-ordner.ts";
import * as mcp from "../mcp/mcp-dienst.ts";
import { listeWorkflows } from "../workflows/workflow-ordner.ts";
import { base64, sendeDatei } from "./herunterladen.ts";

export function routenAgenten(db: Datenbank, chat: ChatDienst, einstellungen: Einstellungen): Router {
  const router = Router();

  router.get("/", (_anfrage, antwort) => {
    antwort.json(agenten.holeAlleAgenten());
  });

  // Neuer Agent mit Standardwerten (alle Server, überall Freigabe); bearbeitet wird danach.
  // Aus dem Namen entsteht der Dateiname (ABAP-Entwickler → abap-entwickler.agent.md).
  router.post("/", (anfrage, antwort) => {
    antwort.status(201).json(dienst.legeNeuenAn({ name: String(anfrage.body?.name ?? "") }));
  });

  // Eine .agent.md aus Eclipse, VS Code oder dieser App. Gibt es den Agenten schon, kommt { art: "konflikt" }
  // zurück; mit ersetzen: true wird überschrieben, mit name unter anderem Namen importiert.
  router.post("/import", async (anfrage, antwort) => {
    const datei = anfrage.body?.datei;
    // Ohne Modell-Liste (Copilot nicht erreichbar) fällt das Modell weg – der Import meldet das
    const modelle = await chat.modelle().catch(() => []);
    let instructions: string[] = [];
    let skills: string[] = [];
    try {
      const gefunden = durchsuche(einstellungen.instructionsOrdner);
      instructions = gefunden.instructions.map((i) => i.pfad);
      skills = gefunden.skills.map((s) => s.pfad);
    } catch {
      // Ordner nicht lesbar: dann gibt es nichts zuzuordnen
    }
    const workflows = listeWorkflows(einstellungen.workflowOrdner).map((w) => w.id);
    const ergebnis = importiereAgent(
      { pfad: String(datei?.pfad ?? ""), daten: base64(datei?.base64) },
      { modelle, instructions, skills, workflows },
      { ersetzen: anfrage.body?.ersetzen === true, ...(anfrage.body?.name ? { name: String(anfrage.body.name) } : {}) },
    );
    if (ergebnis.art === "importiert") await chat.konfigurationGeaendert();
    antwort.json(ergebnis);
  });

  // Die Datei zum Herunterladen – so, wie Copilot in Eclipse und VS Code sie liest
  router.get("/:id/export", (anfrage, antwort) => {
    const { dateiname, daten } = exportiereAgent(anfrage.params.id);
    sendeDatei(antwort, dateiname, daten, "text/markdown; charset=utf-8");
  });

  // Markdown-Modus: die Datei als Text lesen und so speichern, wie David sie geschrieben hat
  router.get("/:id/datei", (anfrage, antwort) => {
    antwort.json({ text: agenten.leseText(anfrage.params.id) });
  });

  router.put("/:id/datei", async (anfrage, antwort) => {
    const { id } = anfrage.params;
    dienst.holeVorhandenen(id);
    const text = String(anfrage.body?.text ?? "");
    await chat.pruefeModellWahl(dienst.pruefeText(id, text).modellWahl);
    agenten.schreibeText(id, text);
    await chat.konfigurationGeaendert();
    antwort.json(agenten.holeAgent(id));
  });

  router.put("/:id", async (anfrage, antwort) => {
    dienst.holeVorhandenen(anfrage.params.id);
    const daten = dienst.pruefeEingabe(anfrage.body, anfrage.params.id);
    await chat.pruefeModellWahl(daten.modellWahl);
    agenten.aendereAgent(anfrage.params.id, daten);
    await chat.konfigurationGeaendert();
    antwort.json(agenten.holeAgent(anfrage.params.id));
  });

  router.post("/:id/kopieren", (anfrage, antwort) => {
    antwort.status(201).json(dienst.kopiere(anfrage.params.id));
  });

  // Seine Chats übernimmt der Standard-Agent
  router.delete("/:id", async (anfrage, antwort) => {
    if (chat.agentArbeitet(anfrage.params.id)) throw new Fehler(409, "Der Agent arbeitet gerade in einem Chat. Bitte warten oder dort abbrechen.");
    dienst.loesche(db, anfrage.params.id);
    await chat.konfigurationGeaendert();
    antwort.json({ geloescht: true });
  });

  // Alle Server mit den Regeln dieses Agenten
  router.get("/:id/regeln", (anfrage, antwort) => {
    dienst.holeVorhandenen(anfrage.params.id);
    antwort.json(dienst.regelnDesAgenten(anfrage.params.id));
  });

  // Regel für ein Tool setzen. Tool "*" = Standardregel des Servers, Regel "standard" = eigene Regel entfernen.
  // Body: { regel, umgebung? }.
  // Wirkt sofort, auch für Agenten, die gerade arbeiten (das Gateway liest bei jedem Aufruf neu).
  router.put("/:id/regeln/:server/:tool", async (anfrage, antwort) => {
    const { id, server, tool } = anfrage.params;
    dienst.holeVorhandenen(id);
    const regel = anfrage.body?.regel;
    if (!istRegel(regel) && regel !== "standard") throw new Fehler(400, `Unbekannte Regel ${regel}`);
    // Ohne Angabe: im Chat; "hintergrund" = geplante Aufgaben und Workflows (E-168)
    const umgebung = anfrage.body?.umgebung === "hintergrund" ? "hintergrund" : "chat";
    mcp.setzeRegel(id, server, tool, regel, umgebung);
    // Verbieten bzw. Erlauben ändert, welche Tools angeboten werden – das braucht eine neue Sitzung.
    await chat.konfigurationGeaendert();
    antwort.json(dienst.regelnDesAgenten(id));
  });

  return router;
}
