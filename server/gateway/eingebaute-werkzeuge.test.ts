// Eingebaute Werkzeuge (E-162): kommen standardmäßig mit, lassen sich je Agent verbieten oder unter Freigabe
// stellen – wie die Tools eines MCP-Servers. npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { alleEingebauten } from "../../gemeinsam/eingebaut.ts";
import { regelnDesAgenten } from "../agenten/agenten-dienst.ts";
import { setzeRegel } from "../agenten/tool-regeln.ts";
import { holeEintraegeDerAufgabe } from "../datenbank/postfach.ts";
import { aufbauen, warteBis } from "../testhilfe.ts";

const namen = (tools: { name: string }[]) => tools.map((t) => t.name);

test("Ohne Regel bekommt jeder Agent die eingebauten Werkzeuge; die Agenten-Seite zeigt sie mit „Erlauben“", async () => {
  const { chat, sitzungsStarts, status } = aufbauen();
  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "Hallo");
  await warteBis(() => status(id) === "bereit");
  for (const name of ["rueckfrage_stellen", "plan_setzen", "datei_bereitstellen", "word_erstellen", "excel_erstellen", "powerpoint_erstellen"]) {
    assert.ok(namen(sitzungsStarts[0].plattformTools).includes(name), name);
  }
  const eingebaut = regelnDesAgenten("standard").find((r) => r.schluessel === "eingebaut");
  assert.equal(eingebaut?.standardRegel, "erlauben");
  assert.deepEqual(namen(eingebaut?.tools ?? []), [...alleEingebauten]);
  assert.ok(eingebaut?.tools.every((t) => t.beschreibung.length > 0));
});

test("Verbieten nimmt das Werkzeug aus der Sitzung; Freigabe lässt den Aufruf auf David warten", async () => {
  let ergebnis: Promise<string> | null = null;
  const { chat, sitzungsStarts, status, db } = aufbauen(async (_text, sitzung) => {
    const plan = sitzung.plattformTools.find((t) => t.name === "plan_setzen");
    ergebnis = Promise.resolve(plan?.fuehreAus({ schritte: [{ text: "Lesen", status: "laeuft" }] }) ?? "fehlt");
    await ergebnis;
  });
  setzeRegel("standard", "eingebaut", "word_erstellen", "verbieten");
  setzeRegel("standard", "eingebaut", "plan_setzen", "freigabe");
  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "Plane");

  await warteBis(() => holeEintraegeDerAufgabe(db, id).some((e) => e.status === "offen"));
  assert.ok(!namen(sitzungsStarts[0].plattformTools).includes("word_erstellen"));
  const vorschlag = holeEintraegeDerAufgabe(db, id).find((e) => e.status === "offen")!;
  assert.deepEqual([vorschlag.art, vorschlag.server, vorschlag.tool], ["freigabe", "eingebaut", "plan_setzen"]);

  chat.entscheide(vorschlag.nr, { art: "freigegeben" });
  await warteBis(() => status(id) === "bereit");
  assert.match(await ergebnis!, /Plan aktualisiert/);
});
