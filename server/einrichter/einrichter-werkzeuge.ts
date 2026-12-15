// Die Werkzeuge des Einrichters (E-174): lesen, was eingerichtet ist, und Skills, Instructions, Agenten und
// geplante Aufgaben anlegen oder ändern. Workflows nicht. Löschen gibt es hier nicht – das macht David in der App.
//
// Jeder Aufruf geht durch das Tool-Gateway (Regeln unter „einrichtung“, voreingestellt: lesen erlaubt, alles
// andere Freigabe). Geprüft wird vor der Freigabe: Die Karte zeigt genau das, was gespeichert wird – ein
// Aufruf, der ohnehin scheitern würde, kommt gar nicht erst zu David.
import fs from "node:fs";
import path from "node:path";
import { einrichterId, einrichtungServer, nurDirekt } from "../../gemeinsam/einrichter.ts";
import type { GeplanteAufgabe, GeplanteAufgabeDaten } from "../../gemeinsam/geplant.ts";
import { leseFrontmatter, setzeKopfWert, trenneKopf, fuegeKopfAn } from "../../gemeinsam/markdown/kopf.ts";
import type { AgentDaten, ModellInfo, ModellWahl } from "../../gemeinsam/typen.ts";
import { legeNeuenAn, pruefeEingabe } from "../agenten/agenten-dienst.ts";
import * as agenten from "../agenten/agenten-ordner.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeAlleProjekte } from "../datenbank/projekte.ts";
import type { ToolGateway } from "../gateway/gateway.ts";
import * as ordner from "../instructions/instructions-ordner.ts";
import { liesSkillDatei, pfadImSkill, schreibeSkillText, skillDatei } from "../instructions/skill-dateien.ts";
import { holeAlleServer } from "../mcp/server-liste.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";
import { sprachAgentId } from "../sprache/sprach-agent.ts";

/** Was die Werkzeuge vom Rest der App brauchen */
export interface EinrichtungsKontext {
  db: Datenbank;
  instructionsOrdner: string;
  gateway: ToolGateway;
  chat: {
    modelle(): Promise<ModellInfo[]>;
    pruefeModellWahl(wahl: ModellWahl): Promise<void>;
    konfigurationGeaendert(): Promise<void>;
  };
  geplant: {
    alle(): GeplanteAufgabe[];
    hole(id: string): GeplanteAufgabe;
    pruefeEingabe(roh: unknown): Promise<GeplanteAufgabeDaten>;
    legeAn(roh: unknown): Promise<GeplanteAufgabe>;
    aendere(id: string, roh: unknown): Promise<GeplanteAufgabe>;
  };
}

const text = (wert: unknown) => (wert === undefined || wert === null ? undefined : String(wert));
const liste = (wert: unknown): string[] | undefined => (Array.isArray(wert) ? wert.map((w) => String(w).trim()).filter(Boolean) : undefined);
const fehlerText = (fehler: unknown) => `Fehler: ${(fehler as Error)?.message ?? fehler}`;

/**
 * Prüfen, Freigabe holen, ausführen. `pruefe` liefert, was in der Freigabe-Karte steht und danach gespeichert
 * wird; wirft es, bekommt der Agent den Fehler, ohne dass David gefragt wird.
 */
function werkzeug<T>(
  k: EinrichtungsKontext,
  def: Omit<PlattformTool, "fuehreAus">,
  pruefe: (argumente: any) => T | Promise<T>,
  fuehreAus: (geprueft: T) => string | Promise<string>,
): PlattformTool {
  const adresse = { server: einrichtungServer, tool: def.name };
  return {
    ...def,
    async fuehreAus(argumente) {
      let geprueft: T;
      try {
        geprueft = await pruefe(argumente);
      } catch (fehler) {
        return fehlerText(fehler);
      }
      const entscheidung = await k.gateway.vorAufruf(adresse, geprueft);
      if (!entscheidung.ausfuehren) return entscheidung.grund;
      try {
        const ergebnis = await fuehreAus(geprueft);
        k.gateway.nachAufruf(adresse, geprueft, ergebnis);
        return ergebnis;
      } catch (fehler) {
        return fehlerText(fehler);
      }
    },
  };
}

export function erstelleEinrichtungsWerkzeuge(k: EinrichtungsKontext): PlattformTool[] {
  return [lesen(k), skillSpeichern(k), instructionSpeichern(k), agentSpeichern(k), geplanteAufgabeSpeichern(k)].filter(
    (tool) => k.gateway.regel({ server: einrichtungServer, tool: tool.name }) !== "verbieten",
  );
}

/** Für die Agenten-Seite: Name → Beschreibung (ausgeführt wird dabei nichts) */
export function einrichtungsBeschreibungen(): Record<string, string> {
  const ohne = { gateway: { regel: () => "erlauben" } } as unknown as EinrichtungsKontext;
  return Object.fromEntries(erstelleEinrichtungsWerkzeuge(ohne).map((t) => [t.name, t.beschreibung]));
}

// ---------------------------------------------------------------------------------------------
// Lesen
// ---------------------------------------------------------------------------------------------

function findeSkill(k: EinrichtungsKontext, angabe: string) {
  const skills = ordner.durchsuche(k.instructionsOrdner).skills;
  return skills.find((s) => s.pfad === angabe) ?? skills.find((s) => s.name === angabe || path.posix.basename(s.pfad) === angabe) ?? null;
}

function findeInstruction(k: EinrichtungsKontext, angabe: string) {
  const name = angabe.replace(/\.instructions\.md$/, "");
  const alle = ordner.durchsuche(k.instructionsOrdner).instructions;
  return alle.find((i) => i.pfad === angabe) ?? alle.find((i) => path.posix.basename(i.pfad) === `${name}${ordner.instructionEndung}`) ?? null;
}

function findeAgent(angabe: string) {
  const gesucht = angabe.trim().toLowerCase();
  return agenten.holeAgent(angabe.trim()) ?? agenten.holeAlleAgenten().find((a) => a.name.toLowerCase() === gesucht) ?? null;
}

async function uebersicht(k: EinrichtungsKontext): Promise<string> {
  const zeilen: string[] = ["## Agenten (Kennung – Name)"];
  for (const a of agenten.holeAlleAgenten()) {
    const zusatz = a.id === einrichterId ? " (du selbst)" : a.id === sprachAgentId ? " (Sprachassistent, nur Sprechen)" : "";
    const teile = [
      a.mcpServer.length > 0 && `MCP: ${a.mcpServer.join(", ")}`,
      a.skills.length > 0 && `Skills: ${a.skills.join(", ")}`,
      a.instructions.length > 0 && `Instructions: ${a.instructions.join(", ")}`,
      a.beauftragt.length > 0 && `beauftragt: ${a.beauftragt.join(", ")}`,
      a.modellWahl.modell && `Modell: ${a.modellWahl.modell}`,
    ].filter(Boolean);
    zeilen.push(`- ${a.id} – ${a.name}${zusatz}${a.beschreibung ? `: ${a.beschreibung}` : ""}${teile.length ? ` | ${teile.join(" | ")}` : ""}`);
  }

  zeilen.push("", "## MCP-Server (Schlüssel: Tools)");
  for (const s of holeAlleServer()) zeilen.push(`- ${s.schluessel} (${s.name}): ${s.tools.map((t) => t.name).join(", ") || "Tools noch nicht ausgelesen"}`);

  try {
    const gefunden = ordner.durchsuche(k.instructionsOrdner);
    zeilen.push("", "## Skills (Pfad)");
    for (const s of gefunden.skills) zeilen.push(`- ${s.pfad}${s.name !== s.pfad ? ` (${s.name})` : ""}: ${s.beschreibung}${s.dateien.length ? ` | Dateien: ${s.dateien.join(", ")}` : ""}`);
    if (gefunden.skills.length === 0) zeilen.push("- keine");
    zeilen.push("", "## Instructions (Pfad)");
    for (const i of gefunden.instructions) zeilen.push(`- ${i.pfad}: ${i.beschreibung}${i.applyTo ? ` (applyTo ${i.applyTo})` : ""}`);
    if (gefunden.instructions.length === 0) zeilen.push("- keine");
  } catch (fehler) {
    zeilen.push("", `Instructions-Ordner: ${(fehler as Error).message}`);
  }

  zeilen.push("", "## Geplante Aufgaben (Id)");
  for (const g of k.geplant.alle()) {
    zeilen.push(`- ${g.id} „${g.name}“ – Agent ${g.agentId}, Zeitplan ${JSON.stringify(g.zeitplan)}${g.aktiv ? "" : ", pausiert"}${g.projektId ? `, Projekt ${g.projektId}` : ""}`);
  }
  if (k.geplant.alle().length === 0) zeilen.push("- keine");

  const projekte = holeAlleProjekte(k.db);
  if (projekte.length > 0) {
    zeilen.push("", "## Projekte (Id – Name)");
    for (const p of projekte) zeilen.push(`- ${p.id} – ${p.name}`);
  }

  try {
    const modelle = await k.chat.modelle();
    zeilen.push("", "## Modelle (Id – Name, Thinking Effort)");
    for (const m of modelle) zeilen.push(`- ${m.id} – ${m.name}${m.denkStufen.length ? ` (${m.denkStufen.join(", ")})` : ""}`);
  } catch {
    // Ohne Modellliste geht es auch: leer = automatisch
  }
  return zeilen.join("\n");
}

function lesen(k: EinrichtungsKontext): PlattformTool {
  return {
    name: "einrichtung_lesen",
    beschreibung:
      "Liest, was in der App eingerichtet ist. art \"uebersicht\": alle Agenten, MCP-Server mit Tools, Skills, Instructions, geplante Aufgaben, " +
      "Projekte und Modelle. Mit art \"agent\", \"skill\", \"instruction\" oder \"geplant\" und name: der vollständige Inhalt (Agent als .agent.md, " +
      "Skill als SKILL.md mit Dateiliste – mit datei eine Datei im Skill, Instruction als Datei, geplante Aufgabe als JSON).",
    parameter: {
      type: "object",
      properties: {
        art: { type: "string", enum: ["uebersicht", "agent", "skill", "instruction", "geplant"] },
        name: { type: "string", description: "Kennung bzw. Pfad wie in der Übersicht (bei art uebersicht weglassen)" },
        datei: { type: "string", description: "Nur bei art skill: Pfad einer Datei im Skill, z. B. references/regeln.md" },
      },
      required: ["art"],
    },
    async fuehreAus(argumente) {
      const adresse = { server: einrichtungServer, tool: "einrichtung_lesen" };
      const entscheidung = await k.gateway.vorAufruf(adresse, argumente);
      if (!entscheidung.ausfuehren) return entscheidung.grund;
      try {
        const ergebnis = await lies(k, argumente);
        k.gateway.nachAufruf(adresse, argumente, ergebnis);
        return ergebnis;
      } catch (fehler) {
        return fehlerText(fehler);
      }
    },
  };
}

async function lies(k: EinrichtungsKontext, argumente: any): Promise<string> {
  const art = String(argumente?.art ?? "uebersicht");
  const name = String(argumente?.name ?? "").trim();
  if (art === "uebersicht") return uebersicht(k);
  if (!name) throw new Error("name fehlt.");
  switch (art) {
    case "agent": {
      const agent = findeAgent(name);
      if (!agent) throw new Error(`Den Agenten „${name}“ gibt es nicht.`);
      return agenten.leseText(agent.id);
    }
    case "skill": {
      const skill = findeSkill(k, name);
      if (!skill) throw new Error(`Den Skill „${name}“ gibt es nicht.`);
      const skillOrdner = ordner.skillOrdner(k.instructionsOrdner, skill.pfad);
      const datei = String(argumente?.datei ?? "").trim();
      if (datei) {
        const inhalt = liesSkillDatei(skillOrdner, datei);
        return inhalt.text ?? `${datei} ist keine Textdatei (${inhalt.groesse} Bytes).`;
      }
      const skillText = ordner.liesDatei(k.instructionsOrdner, `${skill.pfad}/${skillDatei}`);
      return `Pfad: ${skill.pfad}\nDateien: ${skill.dateien.join(", ") || "keine"}\n\n${skillText}`;
    }
    case "instruction": {
      const instruction = findeInstruction(k, name);
      if (!instruction) throw new Error(`Die Instruction „${name}“ gibt es nicht.`);
      return `Pfad: ${instruction.pfad}\n\n${ordner.liesDatei(k.instructionsOrdner, instruction.pfad)}`;
    }
    case "geplant":
      return JSON.stringify(k.geplant.hole(name), null, 2);
    default:
      throw new Error(`Unbekannte art „${art}“.`);
  }
}

// ---------------------------------------------------------------------------------------------
// Skills und Instructions
// ---------------------------------------------------------------------------------------------

/** Kopf prüfen; `name:` passend zum Ordner setzen, damit Copilot den Skill unter diesem Namen kennt */
function skillText(inhalt: string, name: string): string {
  const { innen, rumpf } = trenneKopf(inhalt);
  if (innen === null) throw new Error("Die SKILL.md braucht einen Kopf (--- name / description ---).");
  const { kopf } = leseFrontmatter(inhalt);
  const beschreibung = (kopf.description ?? "").trim();
  if (!beschreibung) throw new Error("Im Kopf fehlt description – was der Skill tut und wann er gilt.");
  if (beschreibung.length > 1024) throw new Error("description ist länger als 1024 Zeichen.");
  if (!rumpf.trim()) throw new Error("Die SKILL.md hat keinen Inhalt unter dem Kopf.");
  return fuegeKopfAn(setzeKopfWert(innen, "name", name), rumpf);
}

/** Weitere Dateien im Skill: nur Text, nie SKILL.md, keine Ausbrüche aus dem Ordner */
function skillDateien(roh: unknown): { pfad: string; inhalt: string }[] {
  if (roh === undefined || roh === null) return [];
  if (!Array.isArray(roh)) throw new Error("dateien: eine Liste von { pfad, inhalt } erwartet.");
  if (roh.length > 30) throw new Error("Höchstens 30 Dateien auf einmal.");
  return roh.map((d: any) => {
    const pfad = String(d?.pfad ?? "").replace(/\\/g, "/").replace(/^\/+/, "").trim();
    if (!pfad || pfad.toLowerCase() === skillDatei.toLowerCase()) throw new Error(`Ungültiger Dateipfad „${pfad}“ – die SKILL.md steht in inhalt.`);
    // Prüft den Pfad wie beim Speichern, nur gegen einen gedachten Ordner
    pfadImSkill(path.resolve("/skill"), pfad);
    return { pfad, inhalt: String(d?.inhalt ?? "") };
  });
}

function skillSpeichern(k: EinrichtungsKontext): PlattformTool {
  return werkzeug(
    k,
    {
      name: "skill_speichern",
      beschreibung:
        "Legt einen Skill an oder ersetzt die SKILL.md eines vorhandenen (name = Pfad aus der Übersicht oder neuer Name aus Kleinbuchstaben, " +
        "Ziffern, - und _). inhalt ist die vollständige SKILL.md mit Kopf (name, description). Optional weitere Textdateien im Skill " +
        "(references/…, scripts/…, assets/…); vorhandene mit demselben Pfad werden ersetzt, andere bleiben. Braucht die Freigabe des Nutzers.",
      parameter: {
        type: "object",
        properties: {
          name: { type: "string", description: "Pfad eines vorhandenen Skills oder Name des neuen" },
          inhalt: { type: "string", description: "Die vollständige SKILL.md" },
          dateien: {
            type: "array",
            description: "Weitere Textdateien im Skill (optional)",
            items: {
              type: "object",
              properties: { pfad: { type: "string", description: "z. B. references/regeln.md" }, inhalt: { type: "string" } },
              required: ["pfad", "inhalt"],
            },
          },
        },
        required: ["name", "inhalt"],
      },
    },
    (a) => {
      const angabe = String(a?.name ?? "").trim();
      const vorhanden = findeSkill(k, angabe);
      const name = vorhanden ? path.posix.basename(vorhanden.pfad) : angabe;
      if (!vorhanden && !ordner.namensMuster.test(name)) throw new Error(ordner.namensRegel);
      const dateien = skillDateien(a?.dateien);
      return { skill: vorhanden?.pfad ?? name, neu: !vorhanden, inhalt: skillText(String(a?.inhalt ?? ""), name), ...(dateien.length ? { dateien } : {}) };
    },
    async (s) => {
      // Inzwischen angelegt? Dann wird er ersetzt wie ein vorhandener.
      const pfad = s.neu && !fs.existsSync(path.join(k.instructionsOrdner, s.skill, skillDatei)) ? ordner.legeSkillAn(k.instructionsOrdner, s.skill) : s.skill;
      ordner.schreibeDatei(k.instructionsOrdner, `${pfad}/${skillDatei}`, s.inhalt);
      const skillOrdner = ordner.skillOrdner(k.instructionsOrdner, pfad);
      for (const d of s.dateien ?? []) schreibeSkillText(skillOrdner, d.pfad, d.inhalt);
      await k.chat.konfigurationGeaendert();
      const dateien = s.dateien?.length ? ` mit ${s.dateien.length} weiteren Datei(en)` : "";
      return `Skill ${pfad} ${s.neu ? "angelegt" : "gespeichert"}${dateien}. Einem Agenten zugeordnet ist er erst, wenn du ihn bei agent_speichern unter skills nennst.`;
    },
  );
}

function instructionSpeichern(k: EinrichtungsKontext): PlattformTool {
  return werkzeug(
    k,
    {
      name: "instruction_speichern",
      beschreibung:
        "Legt eine Instruction an (<name>.instructions.md oben im Instructions-Ordner) oder ersetzt eine vorhandene (name = Pfad aus der Übersicht). " +
        "inhalt ist die vollständige Datei mit Kopf (description, applyTo). Braucht die Freigabe des Nutzers.",
      parameter: {
        type: "object",
        properties: {
          name: { type: "string", description: "Pfad einer vorhandenen Instruction oder Name der neuen (Kleinbuchstaben, Ziffern, - und _)" },
          inhalt: { type: "string", description: "Die vollständige Datei" },
        },
        required: ["name", "inhalt"],
      },
    },
    (a) => {
      const angabe = String(a?.name ?? "").trim();
      const inhalt = String(a?.inhalt ?? "");
      const vorhanden = findeInstruction(k, angabe);
      const name = angabe.replace(/\.instructions\.md$/, "");
      if (!vorhanden && !ordner.namensMuster.test(name)) throw new Error(ordner.namensRegel);
      if (trenneKopf(inhalt).innen === null) throw new Error("Die Instruction braucht einen Kopf (--- description / applyTo ---).");
      if (!trenneKopf(inhalt).rumpf.trim()) throw new Error("Die Instruction hat keinen Inhalt unter dem Kopf.");
      return { instruction: vorhanden?.pfad ?? `${name}${ordner.instructionEndung}`, neu: !vorhanden, inhalt };
    },
    async (i) => {
      const pfad = i.neu && !fs.existsSync(path.join(k.instructionsOrdner, i.instruction)) ? ordner.legeInstructionAn(k.instructionsOrdner, i.instruction.replace(/\.instructions\.md$/, "")) : i.instruction;
      ordner.schreibeDatei(k.instructionsOrdner, pfad, i.inhalt);
      await k.chat.konfigurationGeaendert();
      return `Instruction ${pfad} ${i.neu ? "angelegt" : "gespeichert"}. Wirksam wird sie bei den Agenten, denen sie zugeordnet ist (agent_speichern, instructions).`;
    },
  );
}

// ---------------------------------------------------------------------------------------------
// Agenten
// ---------------------------------------------------------------------------------------------

function agentSpeichern(k: EinrichtungsKontext): PlattformTool {
  return werkzeug(
    k,
    {
      name: "agent_speichern",
      beschreibung:
        "Legt einen Agenten an (ohne kennung) oder ändert einen vorhandenen (kennung aus der Übersicht). Beim Ändern bleibt, was du weglässt. " +
        "Listen ersetzen die bisherigen vollständig. mcpServer, skills und instructions wie in der Übersicht; beauftragt: Kennungen der Agenten, " +
        "die er beauftragen darf (dann ist er Orchestrator). Freigabe-Regeln stellt der Nutzer auf der Agenten-Seite ein – ein neuer Agent fragt " +
        "bei jedem MCP-Tool nach. Den Einrichter und den Sprachassistenten kannst du nicht ändern. Braucht die Freigabe des Nutzers.",
      parameter: {
        type: "object",
        properties: {
          kennung: { type: "string", description: "Nur zum Ändern: Kennung des Agenten" },
          name: { type: "string" },
          beschreibung: { type: "string", description: "Ein Satz: wofür der Agent da ist" },
          auftrag: { type: "string", description: "Systemprompt: wer er ist, wie er arbeitet, was er nicht tut" },
          modell: { type: "string", description: "Modell-Id bei Aufträgen (leer = automatisch)" },
          denkaufwand: { type: "string", description: "Thinking Effort, z. B. low, medium, high (leer = Standard)" },
          mcpServer: { type: "array", items: { type: "string" }, description: "Schlüssel der MCP-Server" },
          skills: { type: "array", items: { type: "string" }, description: "Pfade der Skills" },
          instructions: { type: "array", items: { type: "string" }, description: "Pfade der Instructions" },
          beauftragt: { type: "array", items: { type: "string" }, description: "Kennungen der Agenten, die er beauftragen darf" },
          maxAuftraege: { type: "number", description: "Höchstzahl Aufträge (nur mit beauftragt)" },
        },
        required: ["name"],
      },
    },
    async (a) => {
      const kennung = String(a?.kennung ?? "").trim();
      const vorher = kennung ? agenten.holeAgent(kennung) : null;
      if (kennung && !vorher) throw new Error(`Den Agenten „${kennung}“ gibt es nicht. Ohne kennung entsteht ein neuer.`);
      if (kennung && (nurDirekt(kennung) || kennung === sprachAgentId)) throw new Error("Diesen Agenten ändert nur der Nutzer selbst auf der Agenten-Seite.");
      const roh: AgentDaten = {
        name: text(a?.name) ?? vorher?.name ?? "",
        beschreibung: text(a?.beschreibung) ?? vorher?.beschreibung ?? "",
        auftrag: text(a?.auftrag) ?? vorher?.auftrag ?? "",
        modellWahl: {
          modell: text(a?.modell) ?? vorher?.modellWahl.modell ?? "",
          denkaufwand: text(a?.denkaufwand) ?? vorher?.modellWahl.denkaufwand ?? "",
          kontext: vorher?.modellWahl.kontext ?? "standard",
        },
        mcpServer: liste(a?.mcpServer) ?? vorher?.mcpServer ?? [],
        instructions: liste(a?.instructions) ?? vorher?.instructions ?? [],
        skills: liste(a?.skills) ?? vorher?.skills ?? [],
        workflows: vorher?.workflows ?? [],
        beauftragt: liste(a?.beauftragt) ?? vorher?.beauftragt ?? [],
        maxAuftraege: a?.maxAuftraege !== undefined ? Number(a.maxAuftraege) : (vorher?.maxAuftraege ?? 12),
      };
      if (!vorher && !roh.auftrag.trim()) throw new Error("Ein neuer Agent braucht einen Auftrag.");
      const daten = pruefeEingabe(roh, kennung || undefined);
      const gefunden = ordner.durchsuche(k.instructionsOrdner);
      const fehlendeSkills = daten.skills.filter((p) => !gefunden.skills.some((s) => s.pfad === p));
      if (fehlendeSkills.length > 0) throw new Error(`Unbekannte Skills: ${fehlendeSkills.join(", ")} (Pfade wie in der Übersicht).`);
      const fehlendeInstructions = daten.instructions.filter((p) => !gefunden.instructions.some((i) => i.pfad === p));
      if (fehlendeInstructions.length > 0) throw new Error(`Unbekannte Instructions: ${fehlendeInstructions.join(", ")} (Pfade wie in der Übersicht).`);
      await k.chat.pruefeModellWahl(daten.modellWahl);
      return { ...daten, ...(kennung ? { kennung } : {}) } as AgentDaten & { kennung?: string };
    },
    async ({ kennung, ...daten }) => {
      const agent = kennung ? (agenten.aendereAgent(kennung, daten), agenten.holeAgent(kennung)!) : legeNeuenAn(daten);
      await k.chat.konfigurationGeaendert();
      return `Agent ${agent.name} (${agent.id}) ${kennung ? "geändert" : "angelegt"}. Er steht auf der Seite Agenten und im Chat zur Wahl.`;
    },
  );
}

// ---------------------------------------------------------------------------------------------
// Geplante Aufgaben
// ---------------------------------------------------------------------------------------------

function geplanteAufgabeSpeichern(k: EinrichtungsKontext): PlattformTool {
  return werkzeug(
    k,
    {
      name: "geplante_aufgabe_speichern",
      beschreibung:
        "Legt eine geplante Aufgabe an (ohne id) oder ändert eine vorhandene (id aus der Übersicht; was du weglässt, bleibt). Ein Agent führt " +
        "den Prompt nach Zeitplan aus, solange die App läuft; der Nutzer ist dabei nicht dabei, Freigaben landen im Postfach. zeitplan: " +
        '{"art":"uhrzeit","uhrzeit":"08:00","wochentage":[1,2,3,4,5]} (0 = Sonntag), {"art":"intervall","minuten":60} oder ' +
        '{"art":"einmalig","zeitpunkt":"2026-12-20T08:00"} (Ortszeit). gesperrteTools: Tools des Agenten, die er hier nicht bekommt, als ' +
        '"server/tool". Der Einrichter selbst und der Sprachassistent können keine geplanten Aufgaben ausführen. Braucht die Freigabe des Nutzers.',
      parameter: {
        type: "object",
        properties: {
          id: { type: "string", description: "Nur zum Ändern" },
          name: { type: "string" },
          prompt: { type: "string", description: "Was der Agent bei jedem Lauf tun soll – vollständig" },
          agent: { type: "string", description: "Kennung des Agenten" },
          modell: { type: "string", description: "Modell-Id (leer = automatisch)" },
          denkaufwand: { type: "string" },
          projekt: { type: "string", description: "Id eines Projekts (optional)" },
          zeitplan: { type: "object" },
          gesperrteTools: { type: "array", items: { type: "string" } },
          aktiv: { type: "boolean", description: "false = pausiert anlegen" },
        },
        required: ["name"],
      },
    },
    async (a) => {
      const id = String(a?.id ?? "").trim();
      const vorher = id ? k.geplant.hole(id) : null;
      const agentId = a?.agent !== undefined ? (findeAgent(String(a.agent))?.id ?? String(a.agent)) : vorher?.agentId;
      const roh = {
        name: text(a?.name) ?? vorher?.name,
        prompt: text(a?.prompt) ?? vorher?.prompt,
        agentId,
        modellWahl: {
          modell: text(a?.modell) ?? vorher?.modellWahl.modell ?? "",
          denkaufwand: text(a?.denkaufwand) ?? vorher?.modellWahl.denkaufwand ?? "",
          kontext: vorher?.modellWahl.kontext ?? "standard",
        },
        projektId: a?.projekt !== undefined ? text(a.projekt) || null : (vorher?.projektId ?? null),
        zeitplan: a?.zeitplan ?? vorher?.zeitplan,
        gesperrteTools: liste(a?.gesperrteTools) ?? vorher?.gesperrteTools ?? [],
        aktiv: typeof a?.aktiv === "boolean" ? a.aktiv : (vorher?.aktiv ?? true),
      };
      const daten = await k.geplant.pruefeEingabe(roh);
      return { ...daten, ...(id ? { id } : {}) } as GeplanteAufgabeDaten & { id?: string };
    },
    async ({ id, ...daten }) => {
      const aufgabe = id ? await k.geplant.aendere(id, daten) : await k.geplant.legeAn(daten);
      const naechste = aufgabe.naechsteAusfuehrung ? `, nächster Lauf ${new Date(aufgabe.naechsteAusfuehrung).toLocaleString("de-DE")}` : "";
      return `Geplante Aufgabe „${aufgabe.name}“ (${aufgabe.id}) ${id ? "geändert" : "angelegt"}${aufgabe.aktiv ? naechste : ", pausiert"}. Sie steht auf der Seite Geplante Aufgaben.`;
    },
  );
}
