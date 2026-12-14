// Bis 2026-12-13 standen die Agenten in der Datenbank (Tabellen agenten und tool_regeln). Beim ersten Start
// danach legt die App jeden als Datei <id>.agent.md im Agenten-Ordner ab und löscht die Tabellen (E-145).
//
// Kennungen: "standard" und "sprache" bleiben. Agenten mit einer zufälligen Kennung (UUID) bekommen eine aus
// ihrem Namen (abap-entwickler), damit die Dateien lesbar heißen. Alles, was auf die alte Kennung zeigt, zieht
// mit: Chats, geplante Aufgaben, Verbrauch, Workflow-Dateien, laufende Workflows und „Darf beauftragen“.
import fs from "node:fs";
import path from "node:path";
import type { AgentDaten, ModellWahl } from "../../gemeinsam/typen.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { istRegel, projektRegeln, regelSchluessel, standardAuftraege, type Regeln } from "./agent-datei.ts";
import { dateiVon, freieKennung, kennungsMuster, speichere } from "./agenten-ordner.ts";

interface AlteZeile {
  id: string;
  name: string;
  auftrag: string;
  modell: string;
  denkaufwand: string;
  kontext: ModellWahl["kontext"];
  mcp_server: string;
  instructions: string;
  skills: string;
  // Spalten, die später dazukamen – in sehr alten Datenbanken fehlen sie
  workflows?: string;
  beauftragt?: string;
  max_auftraege?: number;
  projekt_tools?: string;
  erstellt_am: string;
}

const uuidMuster = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function gibtTabelle(db: Datenbank, name: string): boolean {
  return !!db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name);
}

const liste = (json: string | undefined, vorgabe: string[] = []): string[] => {
  try {
    const wert = JSON.parse(json ?? "null");
    return Array.isArray(wert) ? wert.map(String) : vorgabe;
  } catch {
    return vorgabe;
  }
};

/** `workflowOrdner`: Workflow-Dateien, in denen Agenten-Kennungen stehen. Liefert alt → neu. */
export function uebernimmAgentenAusDatenbank(db: Datenbank, workflowOrdner: string): Map<string, string> {
  const umbenannt = new Map<string, string>();
  if (!gibtTabelle(db, "agenten")) return umbenannt;

  const zeilen = db.prepare(`SELECT * FROM agenten ORDER BY erstellt_am`).all() as unknown as AlteZeile[];
  const regelZeilen = gibtTabelle(db, "tool_regeln")
    ? (db.prepare(`SELECT agent_id, server, tool, regel FROM tool_regeln`).all() as unknown as { agent_id: string; server: string; tool: string; regel: string }[])
    : [];

  // Erst alle neuen Kennungen, denn „Darf beauftragen“ zeigt auf andere Agenten
  const neueIds: string[] = [];
  for (const z of zeilen) {
    const neu = uuidMuster.test(z.id) || !kennungsMuster.test(z.id) ? freieKennung(z.name, neueIds) : z.id;
    neueIds.push(neu);
    if (neu !== z.id) umbenannt.set(z.id, neu);
  }
  const neuVon = (id: string) => umbenannt.get(id) ?? id;

  for (const z of zeilen) {
    const id = neuVon(z.id);
    // Gibt es die Datei schon (z. B. von Hand angelegt), gewinnt die Datei
    if (fs.existsSync(dateiVon(id)!)) continue;
    const daten: AgentDaten = {
      name: z.name,
      beschreibung: "",
      auftrag: z.auftrag,
      modellWahl: { modell: z.modell, denkaufwand: z.denkaufwand, kontext: z.kontext === "lang" ? "lang" : "standard" },
      mcpServer: liste(z.mcp_server),
      instructions: liste(z.instructions),
      skills: liste(z.skills),
      workflows: liste(z.workflows),
      beauftragt: liste(z.beauftragt).map(neuVon),
      maxAuftraege: z.max_auftraege ?? standardAuftraege,
    };
    // Nicht angehakte Projekt-Werkzeuge sind jetzt verbotene eingebaute Werkzeuge (E-162)
    const regeln: Regeln = z.projekt_tools === undefined ? {} : projektRegeln(liste(z.projekt_tools));
    for (const r of regelZeilen) if (r.agent_id === z.id && istRegel(r.regel)) regeln[regelSchluessel(r.server, r.tool)] = r.regel;
    speichere(id, daten, regeln);
  }

  // Verweise auf umbenannte Agenten; die Kennungen sind UUIDs, kommen also nirgends zufällig sonst vor
  db.exec("BEGIN");
  try {
    for (const [alt, neu] of umbenannt) {
      for (const tabelle of ["aufgaben", "geplante_aufgaben", "verbrauch"]) {
        if (gibtTabelle(db, tabelle)) db.prepare(`UPDATE ${tabelle} SET agent_id = ? WHERE agent_id = ?`).run(neu, alt);
      }
      if (gibtTabelle(db, "workflow_laeufe")) {
        db.prepare(`UPDATE workflow_laeufe SET definition = replace(definition, ?, ?)`).run(JSON.stringify(alt), JSON.stringify(neu));
      }
    }
    db.exec(`DROP TABLE agenten`);
    if (gibtTabelle(db, "tool_regeln")) db.exec(`DROP TABLE tool_regeln`);
    db.exec("COMMIT");
  } catch (fehler) {
    db.exec("ROLLBACK");
    throw fehler;
  }

  if (umbenannt.size > 0 && fs.existsSync(workflowOrdner)) {
    for (const name of fs.readdirSync(workflowOrdner).filter((n) => n.endsWith(".workflow.json"))) {
      const datei = path.join(workflowOrdner, name);
      const vorher = fs.readFileSync(datei, "utf8");
      let text = vorher;
      for (const [alt, neu] of umbenannt) text = text.split(JSON.stringify(alt)).join(JSON.stringify(neu));
      if (text !== vorher) fs.writeFileSync(datei, text, "utf8");
    }
  }
  console.log(`Agenten aus der Datenbank als Dateien abgelegt: ${neueIds.join(", ")}`);
  return umbenannt;
}
