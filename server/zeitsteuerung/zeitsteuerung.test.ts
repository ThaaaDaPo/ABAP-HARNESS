// Prüft die Zeitsteuerung: fällig zur Uhrzeit, einmalig und im Intervall – nur solange die App läuft,
// Verpasstes wird nicht nachgeholt (E-70). npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { naechsteUhrzeit, Zeitsteuerung, type Plan } from "./zeitsteuerung.ts";

/** Eine Quelle mit einem Eintrag; merkt sich Starts und Auslassungen */
function quelle(plan: Plan, laeuftNoch = false) {
  const gestartet: string[] = [];
  const ausgelassen: string[] = [];
  return {
    gestartet,
    ausgelassen,
    quelle: {
      geplante: () => [{ id: "a", zeitplan: plan }],
      laeuftNoch: () => laeuftNoch,
      starte: (id: string) => void gestartet.push(id),
      protokolliere: () => {},
      ausgelassen: (_id: string, grund: string) => void ausgelassen.push(grund),
    },
  };
}

const um = (text: string) => new Date(text);

test("Einmalig: startet genau einmal zum Zeitpunkt", () => {
  const q = quelle({ art: "einmalig", zeitpunkt: "2026-12-14T08:00" });
  const steuerung = new Zeitsteuerung(q.quelle, um("2026-12-14T07:59:00"));
  steuerung.pruefe(um("2026-12-14T07:59:30"));
  assert.deepEqual(q.gestartet, []);
  steuerung.pruefe(um("2026-12-14T08:00:10"));
  steuerung.pruefe(um("2026-12-14T08:00:40"));
  assert.deepEqual(q.gestartet, ["a"]);
});

test("Einmalig: Verpasst (App lief nicht) wird nicht nachgeholt", () => {
  const q = quelle({ art: "einmalig", zeitpunkt: "2026-12-14T08:00" });
  // Die App startet erst um 9 Uhr
  const steuerung = new Zeitsteuerung(q.quelle, um("2026-12-14T09:00:00"));
  steuerung.pruefe(um("2026-12-14T09:00:30"));
  assert.deepEqual(q.gestartet, []);
  // Ruhezustand: Der Takt kommt erst 20 Minuten nach dem Zeitpunkt
  const schlaf = new Zeitsteuerung(q.quelle, um("2026-12-14T07:59:50"));
  schlaf.pruefe(um("2026-12-14T08:20:00"));
  assert.deepEqual(q.gestartet, []);
});

test("Uhrzeit: nur an den gewählten Wochentagen; nächster Zeitpunkt für die Anzeige", () => {
  const plan: Plan = { art: "uhrzeit", uhrzeit: "08:00", wochentage: [1, 2, 3, 4, 5] };
  // 2026-12-13 ist ein Sonntag
  const q = quelle(plan);
  const steuerung = new Zeitsteuerung(q.quelle, um("2026-12-13T07:59:50"));
  steuerung.pruefe(um("2026-12-13T08:00:20"));
  assert.deepEqual(q.gestartet, []);
  assert.deepEqual(naechsteUhrzeit(plan, um("2026-12-13T09:00:00")), um("2026-12-14T08:00:00"));
  assert.deepEqual(steuerung.naechste("a", plan, um("2026-12-14T07:00:00")), um("2026-12-14T08:00:00"));
});

test("Intervall: erst nach einem vollen Abstand; geänderter Abstand zählt neu", () => {
  let plan: Plan = { art: "intervall", minuten: 10 };
  const gestartet: string[] = [];
  const steuerung = new Zeitsteuerung(
    { geplante: () => [{ id: "a", zeitplan: plan }], laeuftNoch: () => false, starte: (id) => void gestartet.push(id), protokolliere: () => {} },
    um("2026-12-14T08:00:00"),
  );
  steuerung.pruefe(um("2026-12-14T08:00:30"));
  assert.deepEqual(steuerung.naechste("a", plan), um("2026-12-14T08:10:30"));
  steuerung.pruefe(um("2026-12-14T08:10:40"));
  assert.equal(gestartet.length, 1);
  plan = { art: "intervall", minuten: 60 };
  steuerung.pruefe(um("2026-12-14T08:21:00"));
  assert.equal(gestartet.length, 1);
  assert.deepEqual(steuerung.naechste("a", plan), um("2026-12-14T09:21:00"));
});

test("Läuft der letzte noch, entfällt der Start – und die Quelle erfährt es", () => {
  const q = quelle({ art: "einmalig", zeitpunkt: "2026-12-14T08:00" }, true);
  const steuerung = new Zeitsteuerung(q.quelle, um("2026-12-14T07:59:50"));
  steuerung.pruefe(um("2026-12-14T08:00:10"));
  assert.deepEqual(q.gestartet, []);
  assert.equal(q.ausgelassen.length, 1);
});
