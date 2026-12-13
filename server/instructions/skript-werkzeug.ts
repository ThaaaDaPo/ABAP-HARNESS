// Das Werkzeug skript_ausfuehren: Damit startet ein Agent Skripte aus seinen Skills, obwohl die Shell
// gesperrt bleibt. Erlaubt ist nur, was im Ordner scripts/ eines Skills liegt, der dem Agenten zugeordnet
// ist (.js/.mjs mit Node, .ps1 mit PowerShell).
//
// Es gilt eine Regel wie bei MCP-Tools (Agenten-Seite → Regeln, voreingestellt „Freigabe nötig“). Sie steht
// in der Agenten-Datei unter dem Server-Schlüssel „skills“ (regeln: skills/skript_ausfuehren) – den darf kein eigener MCP-Server tragen. Die
// Freigabe-Karte zeigt Skill, Skript, Argumente und den Quelltext; ausgeführt wird nur genau dieser
// Quelltext – hat sich das Skript seitdem geändert, läuft es nicht.
import fs from "node:fs";
import path from "node:path";
import { istSkript, skriptServer, skriptTool } from "../../gemeinsam/skills.ts";
import type { ToolAdresse, ToolGateway } from "../gateway/gateway.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";
import type { ZugeordneterSkill } from "./instructions-ordner.ts";
import { fuehreSkriptAus, zeitlimitSekunden, type SkriptErgebnis } from "./skript-ausfuehren.ts";

export { skriptServer, skriptTool };
export const skriptAdresse: ToolAdresse = { server: skriptServer, tool: skriptTool };

/** Für die Agenten-Seite: so steht das Werkzeug beim Modell (ohne die Liste der Skripte) */
export const skriptBeschreibung =
  "Führt ein Skript aus dem Ordner scripts/ eines deiner Skills aus – Node (.js/.mjs) oder PowerShell (.ps1). " +
  "Die Shell ist gesperrt: Sagt ein Skill, ein Skript zu starten (z. B. `node scripts/pruefe.mjs datei.abap`), nimm dieses Werkzeug. " +
  `Das Skript läuft im Arbeitsverzeichnis, höchstens ${zeitlimitSekunden} Sekunden; du bekommst Exit-Code und Ausgabe. ` +
  "Den Ordner des Skills findet es in der Umgebungsvariable SKILL_ORDNER.";

/** Gespeicherte Argumente eines Aufrufs – so stehen sie in der Freigabe-Karte und im Postfach */
export interface SkriptAufruf {
  skill: string;
  skript: string;
  argumente: string[];
  /** Der Quelltext, den David freigibt */
  quelltext: string;
}

/** Die Skripte eines Skills (Pfade im Skill, z. B. scripts/pruefe.mjs) */
export function skripteDes(skill: Pick<ZugeordneterSkill, "dateien">): string[] {
  return skill.dateien.filter(istSkript);
}

/** Prüft den Aufruf des Agenten und liest das Skript. Wirft einen Text, den der Agent versteht. */
function bereite(skills: ZugeordneterSkill[], argumente: any): { aufruf: SkriptAufruf; datei: string; skill: ZugeordneterSkill } {
  const name = String(argumente?.skill ?? "").trim();
  const skript = String(argumente?.skript ?? "").replace(/\\/g, "/").replace(/^\.?\/+/, "").trim();
  const liste: unknown[] = Array.isArray(argumente?.argumente) ? argumente.argumente : [];
  const skill = skills.find((s) => s.name === name || path.basename(s.ordner) === name);
  if (!skill) throw new Error(`Den Skill „${name}“ hast du nicht. Deine Skills mit Skripten: ${skills.map((s) => s.name).join(", ") || "keine"}.`);
  if (!skripteDes(skill).includes(skript)) {
    throw new Error(`„${skript}“ ist kein Skript von ${skill.name}. Verfügbar: ${skripteDes(skill).join(", ") || "keine"}.`);
  }
  if (liste.length > 20) throw new Error("Höchstens 20 Argumente.");
  const datei = path.join(skill.ordner, ...skript.split("/"));
  return {
    skill,
    datei,
    aufruf: { skill: skill.name, skript, argumente: liste.map((a) => String(a).slice(0, 2000)), quelltext: fs.readFileSync(datei, "utf8") },
  };
}

/** Führt einen freigegebenen Aufruf aus – nur, wenn das Skript noch genau so aussieht wie freigegeben */
export async function fuehreAufrufAus(skills: ZugeordneterSkill[], gespeichert: SkriptAufruf, arbeitsordner: string): Promise<SkriptErgebnis> {
  let bereit: ReturnType<typeof bereite>;
  try {
    bereit = bereite(skills, gespeichert);
  } catch (fehler) {
    return { text: (fehler as Error).message, fehler: true };
  }
  if (bereit.aufruf.quelltext !== gespeichert.quelltext) {
    return { text: `Nicht ausgeführt: ${gespeichert.skript} wurde seit der Freigabe geändert. Bitte erneut aufrufen.`, fehler: true };
  }
  return fuehreSkriptAus({ datei: bereit.datei, argumente: gespeichert.argumente, arbeitsordner, skillOrdner: bereit.skill.ordner });
}

export interface SkriptKontext {
  skills: ZugeordneterSkill[];
  gateway: ToolGateway;
  arbeitsordner: string;
}

/** Das Werkzeug – nur, wenn der Agent Skills mit Skripten hat und es nicht verboten ist */
export function erstelleSkriptWerkzeug({ skills, gateway, arbeitsordner }: SkriptKontext): PlattformTool[] {
  const mitSkripten = skills.filter((s) => skripteDes(s).length > 0);
  if (mitSkripten.length === 0 || gateway.regel(skriptAdresse) === "verbieten") return [];
  const verfuegbar = mitSkripten.map((s) => `${s.name}: ${skripteDes(s).join(", ")}`).join("; ");
  return [
    {
      name: skriptTool,
      beschreibung: `${skriptBeschreibung} Verfügbar: ${verfuegbar}.`,
      parameter: {
        type: "object",
        properties: {
          skill: { type: "string", description: "Name des Skills" },
          skript: { type: "string", description: "Pfad des Skripts im Skill, z. B. scripts/pruefe.mjs" },
          argumente: { type: "array", items: { type: "string" }, description: "Argumente für das Skript, je eins (optional)" },
        },
        required: ["skill", "skript"],
      },
      async fuehreAus(argumente) {
        let aufruf: SkriptAufruf;
        try {
          aufruf = bereite(mitSkripten, argumente).aufruf;
        } catch (fehler) {
          return `Fehler: ${(fehler as Error).message}`;
        }
        const entscheidung = await gateway.vorAufruf(skriptAdresse, aufruf);
        if (!entscheidung.ausfuehren) return entscheidung.grund;
        const ergebnis = await fuehreAufrufAus(mitSkripten, aufruf, arbeitsordner);
        gateway.nachAufruf(skriptAdresse, aufruf, ergebnis.text);
        return ergebnis.text;
      },
    },
  ];
}
