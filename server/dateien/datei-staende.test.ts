// Prüft die Spalte rechts im Chat von der Serverseite: Stand vor dem Schreiben merken, Vorher/Nachher,
// Plan und Datei bereitstellen (E-159, E-160). Läuft ohne Copilot: npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { Ereignis } from "../../gemeinsam/typen.ts";
import { erstellePlattformTools } from "../postfach/plattform-tools.ts";
import { aufbauen, warteBis } from "../testhilfe.ts";
import { dateiImArbeitsordner, holeDateiStaende, holeDateiVergleich, merkeVorher } from "./datei-staende.ts";

test("Dateistände: erster Stand bleibt, nachher kommt von der Platte, außerhalb zählt nicht", async () => {
  const { chat, db } = aufbauen();
  const { id } = await chat.neueAufgabe();
  const ordner = chat.arbeitsordner(id);
  fs.writeFileSync(path.join(ordner, "alt.txt"), "eins\nzwei\n");

  assert.equal(merkeVorher(db, id, ordner, path.join(ordner, "alt.txt")), "alt.txt");
  fs.writeFileSync(path.join(ordner, "alt.txt"), "eins\ndrei\nvier\n");
  // Zweites Schreiben: der Stand von vorher bleibt der vor der ersten Änderung
  merkeVorher(db, id, ordner, path.join(ordner, "alt.txt"));
  fs.writeFileSync(path.join(ordner, "alt.txt"), "eins\ndrei\nvier\nfünf\n");

  assert.equal(merkeVorher(db, id, ordner, "unter/neu.md"), "unter/neu.md");
  fs.mkdirSync(path.join(ordner, "unter"));
  fs.writeFileSync(path.join(ordner, "unter", "neu.md"), "# Neu\n");
  assert.equal(merkeVorher(db, id, ordner, path.join(ordner, "..", "fremd.txt")), null);

  const staende = holeDateiStaende(db, id, ordner);
  assert.deepEqual(
    staende.map((s) => [s.pfad, s.neu, s.rein, s.raus]).sort(),
    [
      ["alt.txt", false, 3, 1],
      ["unter/neu.md", true, 1, 0],
    ],
  );
  assert.deepEqual(holeDateiVergleich(db, id, ordner, "alt.txt"), { pfad: "alt.txt", vorher: "eins\nzwei\n", nachher: "eins\ndrei\nvier\nfünf\n" });
  assert.equal(holeDateiVergleich(db, id, ordner, "unter/neu.md").vorher, null);
  assert.throws(() => holeDateiVergleich(db, id, ordner, "nie.txt"), /nicht geändert/);

  assert.throws(() => dateiImArbeitsordner(ordner, "../fremd.txt"), /nicht gefunden/);
  assert.equal(dateiImArbeitsordner(ordner, "unter/neu.md"), path.join(ordner, "unter", "neu.md"));

  // Gelöschter Chat: keine Stände mehr
  await chat.loescheAufgabe(id);
  assert.equal(holeDateiStaende(db, id, ordner).length, 0);
});

test("Dateistände: Schreibt der Agent über seine Datei-Werkzeuge, merkt sich der Chat den Stand davor", async () => {
  const { chat, db, status } = aufbauen((_text, sitzung) => {
    sitzung.vorSchreiben?.(path.join(sitzung.workspaceOrdner, "bericht.md"));
    fs.writeFileSync(path.join(sitzung.workspaceOrdner, "bericht.md"), "# Bericht\n");
  });
  const { id } = await chat.neueAufgabe();
  chat.nimmNachrichtAn(id, "Schreib einen Bericht");
  await warteBis(() => status(id) === "bereit");
  assert.deepEqual(
    holeDateiStaende(db, id, chat.arbeitsordner(id)).map((s) => [s.pfad, s.neu]),
    [["bericht.md", true]],
  );
});

test("plan_setzen und datei_bereitstellen melden, was rechts im Chat erscheint", async () => {
  const { chat, db } = aufbauen();
  const { id } = await chat.neueAufgabe();
  const ordner = chat.arbeitsordner(id);
  const gemeldet: Ereignis[] = [];
  const werkzeuge = erstellePlattformTools({
    db,
    aufgabeId: id,
    arbeitsordner: ordner,
    melde: (e) => gemeldet.push(e),
    warteAufNutzer: async () => ({ art: "verworfen" }),
  });
  const werkzeug = (name: string) => werkzeuge.find((w) => w.name === name)!;

  const plan = await werkzeug("plan_setzen").fuehreAus({
    schritte: [
      { text: "Lesen", status: "erledigt" },
      { text: "Schreiben", status: "laeuft" },
      { text: "", status: "offen" },
      { text: "Prüfen", status: "unbekannt" },
    ],
  });
  assert.match(plan, /1 von 3 erledigt/);
  assert.deepEqual(gemeldet[0], {
    art: "plan",
    schritte: [
      { text: "Lesen", status: "erledigt" },
      { text: "Schreiben", status: "laeuft" },
      { text: "Prüfen", status: "offen" },
    ],
  });

  assert.match(await werkzeug("datei_bereitstellen").fuehreAus({ pfad: "fehlt.csv" }), /Fehler: fehlt.csv gibt es nicht/);
  assert.match(await werkzeug("datei_bereitstellen").fuehreAus({ pfad: "../aussen.txt" }), /Fehler: .*Arbeitsverzeichnis/);
  fs.writeFileSync(path.join(ordner, "liste.csv"), "a;b\n");
  assert.match(await werkzeug("datei_bereitstellen").fuehreAus({ pfad: "liste.csv", beschreibung: "Die Liste" }), /zum Download bereit/);
  assert.deepEqual(gemeldet.at(-1), {
    art: "datei_bereitgestellt",
    datei: { pfad: "liste.csv", name: "liste.csv", groesse: 4, beschreibung: "Die Liste" },
  });

  // Nicht beantwortete Rückfrage: weitermachen statt abbrechen (E-158)
  assert.match(await werkzeug("rueckfrage_stellen").fuehreAus({ frage: "Welches Paket?" }), /Mach ohne Antwort weiter/);
});
