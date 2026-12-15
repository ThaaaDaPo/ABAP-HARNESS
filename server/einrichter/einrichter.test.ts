// Prüft den Einrichter (E-174): Werkzeuge nur im Chat, den David selbst mit ihm führt; lesen ohne, schreiben mit
// Freigabe; niemand sonst erreicht ihn (Orchestrator, Sprachassistent, Workflow, Zeitplan). npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { einrichterId } from "../../gemeinsam/einrichter.ts";
import { holeAgent, standardAgentId } from "../agenten/agenten-ordner.ts";
import { legeNeuenAn, loesche, pruefeEingabe } from "../agenten/agenten-dienst.ts";
import { beauftragbareAgenten } from "../beauftragung/beauftragung.ts";
import { holeEintraegeDerAufgabe } from "../datenbank/postfach.ts";
import { GeplantDienst } from "../geplant/geplant-dienst.ts";
import { aufbauen, warteBis } from "../testhilfe.ts";
import { richteEinrichterEin } from "./einrichter-agent.ts";
import { EinrichterDienst } from "./einrichter-dienst.ts";

function einrichten(verhalten: Parameters<typeof aufbauen>[0]) {
  const umgebung = aufbauen(verhalten);
  richteEinrichterEin();
  const geplant = new GeplantDienst(umgebung.db, umgebung.chat);
  new EinrichterDienst(umgebung.db, umgebung.chat, geplant, umgebung.einstellungen.instructionsOrdner);
  return { ...umgebung, geplant };
}

const skillText = "---\nname: falsch\ndescription: Prüft ABAP-Code auf Namenskonventionen\n---\n\n# Review\n\n## Workflow\n\n1. Lesen\n";

test("Einrichter: Werkzeuge nur in seinem Chat, lesen ohne Freigabe, Skill speichern mit Freigabe", async () => {
  const werkzeuge: string[][] = [];
  const ergebnisse: string[] = [];
  const { db, chat, einstellungen, status } = einrichten(async (text, sitzung) => {
    werkzeuge.push(sitzung.plattformTools.map((t) => t.name));
    const tool = (name: string) => sitzung.plattformTools.find((t) => t.name === name);
    if (text === "lesen") ergebnisse.push(await tool("einrichtung_lesen")!.fuehreAus({ art: "uebersicht" }));
    if (text === "skill") {
      ergebnisse.push(await tool("skill_speichern")!.fuehreAus({ name: "abap-review", inhalt: skillText, dateien: [{ pfad: "references/regeln.md", inhalt: "Z-Präfix" }] }));
    }
    if (text === "agent") ergebnisse.push(await tool("agent_speichern")!.fuehreAus({ name: "Doku", auftrag: "Du schreibst Doku.", beauftragt: [einrichterId] }));
  });

  // Ein anderer Agent bekommt die Werkzeuge nicht
  const andererChat = await chat.neueAufgabe(standardAgentId);
  chat.nimmNachrichtAn(andererChat.id, "nichts");
  await warteBis(() => status(andererChat.id) === "bereit");
  assert.ok(!werkzeuge[0].includes("skill_speichern"));

  const { id } = await chat.neueAufgabe(einrichterId);
  chat.nimmNachrichtAn(id, "lesen");
  await warteBis(() => status(id) === "bereit");
  assert.ok(werkzeuge[1].includes("agent_speichern") && werkzeuge[1].includes("geplante_aufgabe_speichern"));
  assert.match(ergebnisse[0], /## Agenten/);
  assert.equal(holeEintraegeDerAufgabe(db, id).length, 0, "lesen braucht keine Freigabe");

  chat.nimmNachrichtAn(id, "skill");
  await warteBis(() => status(id) === "wartet");
  const [freigabe] = holeEintraegeDerAufgabe(db, id);
  assert.equal(freigabe.server, "einrichtung");
  assert.equal(freigabe.tool, "skill_speichern");
  assert.ok(!fs.existsSync(path.join(einstellungen.instructionsOrdner, "abap-review")), "vor der Freigabe nichts gespeichert");
  chat.entscheide(freigabe.nr, { art: "freigegeben" });
  await warteBis(() => status(id) === "bereit");
  const gespeichert = fs.readFileSync(path.join(einstellungen.instructionsOrdner, "abap-review", "SKILL.md"), "utf8");
  assert.match(gespeichert, /^---\nname: abap-review\n/, "name passt zum Ordner");
  assert.equal(fs.readFileSync(path.join(einstellungen.instructionsOrdner, "abap-review", "references", "regeln.md"), "utf8"), "Z-Präfix");
  assert.match(ergebnisse[1], /angelegt/);

  // Einen Agenten, der den Einrichter beauftragt, gibt es nicht – abgelehnt, bevor David gefragt wird
  chat.nimmNachrichtAn(id, "agent");
  await warteBis(() => status(id) === "bereit");
  assert.match(ergebnisse[2], /^Fehler: .*Einrichter/);
  assert.equal(holeEintraegeDerAufgabe(db, id).length, 1);
});

test("Einrichter: kein anderer Agent, Sprachassistent, Workflow oder Zeitplan erreicht ihn; löschen geht nicht", async () => {
  const { db, chat, geplant } = einrichten(() => {});
  const orchestrator = legeNeuenAn({ name: "Orchestrator", auftrag: "Koordinieren." });
  assert.throws(() => pruefeEingabe({ ...orchestrator, beauftragt: [einrichterId] }, orchestrator.id), /Einrichter/);
  // Auch wenn es von Hand in der Datei steht: beauftragen lässt er sich nicht
  assert.deepEqual(beauftragbareAgenten({ ...orchestrator, beauftragt: [einrichterId] }), []);

  const { id } = await chat.neueAufgabe(einrichterId);
  assert.throws(() => chat.nimmNachrichtAn(id, "vom Sprachassistenten", [], "sprache"), /selbst/);
  await assert.rejects(() => chat.arbeiteAn(id, "vom Workflow"), /Einrichter/);
  await assert.rejects(
    () => geplant.pruefeEingabe({ name: "Nachts", prompt: "Agenten anlegen", agentId: einrichterId, zeitplan: { art: "intervall", minuten: 60 } }),
    /Einrichter/,
  );
  assert.throws(() => loesche(db, einrichterId), /Einrichter/);
  assert.ok(holeAgent(einrichterId));
});
