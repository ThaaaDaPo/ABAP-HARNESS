// Workflow-Läufe und ihr Protokoll lesen und schreiben: je Baustein eine Zeile, dazu je Teilausführung
// eines Stapels und je Auftrag eines Orchestrators eine eigene Zeile. Das Protokoll ist zugleich der
// gespeicherte Ausführungszustand: Fertige Zeilen werden beim Fortsetzen übernommen, unfertige behalten
// ihre Aufgabe (und damit die Sitzung des Agenten) und machen dort weiter.
//
// Spaltennamen aus Phase 4 bleiben (schritt_id = Baustein, art = Typ, titel = Name, tiefe = Ebene),
// damit bestehende Datenbanken weiterlaufen.
import type { FehlerArt, LaufAusloeser, LaufSchritt, LaufStatus, SchrittStatus, WorkflowDefinition, WorkflowLauf } from "../../gemeinsam/workflow/typen.ts";
import type { Datenbank } from "./datenbank.ts";
import { summeDesWorkflowLaufs } from "./verbrauch.ts";

interface LaufZeile {
  nr: number;
  workflow_id: string;
  workflow_name: string;
  definition: string;
  ausloeser: LaufAusloeser;
  eingaben: string;
  status: LaufStatus;
  aktueller_schritt: string;
  ergebnis: string | null;
  fehler: string | null;
  aufrufer_aufgabe_id: string | null;
  chat_aufgabe_id: string | null;
  eltern_lauf: number | null;
  benachrichtigen: number;
  probelauf: number;
  gestartet_am: string;
  beendet_am: string | null;
}

/** Ein Lauf mit dem, was nur der Server braucht. */
export interface LaufIntern extends WorkflowLauf {
  /** Stand der Workflow-Datei beim Start (Snapshot). Null bei Läufen im alten Format. */
  definition: WorkflowDefinition | null;
  /** Wer ihn gestartet hat (Chat oder Agent in einem anderen Lauf) – null bei manuellem Start und Zeitplan */
  aufruferAufgabeId: string | null;
  /** Der Aufrufer wartet nicht und bekommt am Ende eine Nachricht (E-71) */
  benachrichtigen: boolean;
}

const json = (text: string | null) => (text === null ? null : JSON.parse(text));

function ausZeile(db: Datenbank, zeile: LaufZeile): LaufIntern {
  const roh = JSON.parse(zeile.definition);
  const definition: WorkflowDefinition | null = roh?.version === 3 ? roh : null;
  return {
    nr: zeile.nr,
    workflowId: zeile.workflow_id,
    workflowName: zeile.workflow_name,
    ausloeser: zeile.ausloeser,
    status: zeile.status,
    eingaben: JSON.parse(zeile.eingaben),
    aktuellerSchritt: zeile.aktueller_schritt,
    ergebnis: json(zeile.ergebnis),
    fehler: zeile.fehler,
    gestartetAm: zeile.gestartet_am,
    beendetAm: zeile.beendet_am,
    chatAufgabeId: zeile.chat_aufgabe_id,
    elternLauf: zeile.eltern_lauf,
    creditLimit: roh?.einstellungen?.creditLimit ?? roh?.creditLimit ?? 500,
    verbrauch: summeDesWorkflowLaufs(db, zeile.nr),
    definition,
    aufruferAufgabeId: zeile.aufrufer_aufgabe_id,
    benachrichtigen: zeile.benachrichtigen === 1,
    probelauf: zeile.probelauf === 1,
  };
}

/** Ohne interne Felder, für die Oberfläche. */
export function oeffentlich(lauf: LaufIntern): WorkflowLauf {
  const { definition: _d, aufruferAufgabeId: _r, benachrichtigen: _b, ...rest } = lauf;
  return rest;
}

export interface NeuerLauf {
  workflowId: string;
  definition: WorkflowDefinition;
  ausloeser: LaufAusloeser;
  eingaben: Record<string, unknown>;
  aufruferAufgabeId: string | null;
  chatAufgabeId: string | null;
  elternLauf: number | null;
  benachrichtigen: boolean;
  probelauf: boolean;
}

/** Legt den Lauf an. Status: laeuft. (aufgabe_id stammt aus früheren Versionen und bleibt leer.) */
export function legeLaufAn(db: Datenbank, neu: NeuerLauf): LaufIntern {
  const ergebnis = db
    .prepare(
      `INSERT INTO workflow_laeufe (workflow_id, workflow_name, definition, ausloeser, eingaben, status, aufgabe_id,
         aufrufer_aufgabe_id, chat_aufgabe_id, eltern_lauf, benachrichtigen, probelauf, gestartet_am)
       VALUES (?, ?, ?, ?, ?, 'laeuft', '', ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      neu.workflowId,
      neu.definition.name,
      JSON.stringify(neu.definition),
      neu.ausloeser,
      JSON.stringify(neu.eingaben),
      neu.aufruferAufgabeId,
      neu.chatAufgabeId,
      neu.elternLauf,
      neu.benachrichtigen ? 1 : 0,
      neu.probelauf ? 1 : 0,
      new Date().toISOString(),
    );
  return holeLauf(db, Number(ergebnis.lastInsertRowid))!;
}

export function holeLauf(db: Datenbank, nr: number): LaufIntern | null {
  const zeile = db.prepare(`SELECT * FROM workflow_laeufe WHERE nr = ?`).get(nr) as LaufZeile | undefined;
  return zeile ? ausZeile(db, zeile) : null;
}

/** Nur der Status – z. B. für das Postfach, ohne den ganzen Lauf zu lesen. */
export function laufStatus(db: Datenbank, nr: number): LaufStatus | null {
  return (db.prepare(`SELECT status FROM workflow_laeufe WHERE nr = ?`).get(nr) as { status: LaufStatus } | undefined)?.status ?? null;
}

/** Neueste zuerst. Ohne workflowId alle Workflows. Tests einzelner Bausteine aus Version 2 bleiben ausgeblendet. */
export function holeLaeufe(db: Datenbank, workflowId?: string, anzahl = 100): LaufIntern[] {
  const zeilen = (
    workflowId
      ? db.prepare(`SELECT * FROM workflow_laeufe WHERE workflow_id = ? AND ausloeser <> 'test' ORDER BY nr DESC LIMIT ?`).all(workflowId, anzahl)
      : db.prepare(`SELECT * FROM workflow_laeufe WHERE ausloeser <> 'test' ORDER BY nr DESC LIMIT ?`).all(anzahl)
  ) as unknown as LaufZeile[];
  return zeilen.map((z) => ausZeile(db, z));
}

/** Läufe, die ein Agent aus dieser Aufgabe gestartet hat – im Ablauf-Baum hängen sie unter ihm. */
export function holeLaeufeDesAufrufers(db: Datenbank, aufgabeId: string): LaufIntern[] {
  const zeilen = db.prepare(`SELECT * FROM workflow_laeufe WHERE aufrufer_aufgabe_id = ? ORDER BY nr`).all(aufgabeId) as unknown as LaufZeile[];
  return zeilen.map((z) => ausZeile(db, z));
}

/** Läufe, die beim letzten Beenden der App noch liefen oder warteten. */
export function holeOffeneLaeufe(db: Datenbank): LaufIntern[] {
  const zeilen = db.prepare(`SELECT * FROM workflow_laeufe WHERE status IN ('laeuft', 'wartet') ORDER BY nr`).all() as unknown as LaufZeile[];
  return zeilen.map((z) => ausZeile(db, z));
}

/** Ist der Lauf ein Probelauf? Das Gateway fragt das bei jedem Tool-Aufruf. */
export function istProbelauf(db: Datenbank, nr: number): boolean {
  return (db.prepare(`SELECT probelauf FROM workflow_laeufe WHERE nr = ?`).get(nr) as { probelauf: number } | undefined)?.probelauf === 1;
}

/** Läufe, die auf David warten oder unterbrochen sind – für den Zähler in der Navigation. */
export function zaehleLaeufeMitHandlungsbedarf(db: Datenbank): number {
  return (db.prepare(`SELECT COUNT(*) AS anzahl FROM workflow_laeufe WHERE status IN ('wartet', 'unterbrochen')`).get() as { anzahl: number }).anzahl;
}

/** Aus welchem Chat der Lauf gestartet wurde (E-68). Null, wenn nicht aus einem Chat. */
export function chatDesLaufs(db: Datenbank, nr: number): string | null {
  const zeile = db.prepare(`SELECT chat_aufgabe_id AS chat FROM workflow_laeufe WHERE nr = ?`).get(nr) as { chat: string | null } | undefined;
  return zeile?.chat ?? null;
}

export function setzeStatus(db: Datenbank, nr: number, status: LaufStatus): void {
  db.prepare(`UPDATE workflow_laeufe SET status = ? WHERE nr = ?`).run(status, nr);
}

/** „wartet“, solange irgendeine Zeile des Protokolls auf David wartet – sonst „läuft“. */
export function aktualisiereWartestatus(db: Datenbank, nr: number): void {
  const wartet = db.prepare(`SELECT 1 FROM workflow_schritte WHERE lauf_nr = ? AND status = 'wartet' LIMIT 1`).get(nr) !== undefined;
  db.prepare(`UPDATE workflow_laeufe SET status = ? WHERE nr = ? AND status IN ('laeuft', 'wartet')`).run(wartet ? "wartet" : "laeuft", nr);
}

export function setzeAktuellenSchritt(db: Datenbank, nr: number, titel: string): void {
  db.prepare(`UPDATE workflow_laeufe SET aktueller_schritt = ? WHERE nr = ?`).run(titel, nr);
}

/** Lauf ist fertig (erfolgreich, fehlgeschlagen, abgebrochen) oder unterbrochen. */
export function beendeLauf(db: Datenbank, nr: number, status: LaufStatus, ergebnis: unknown, fehler: string | null): void {
  db.prepare(`UPDATE workflow_laeufe SET status = ?, ergebnis = ?, fehler = ?, aktueller_schritt = '', beendet_am = ? WHERE nr = ?`).run(
    status,
    ergebnis === undefined ? null : JSON.stringify(ergebnis),
    fehler,
    new Date().toISOString(),
    nr,
  );
}

/** Fortsetzen nach Unterbrechung oder Fehler: wieder „läuft“, Fehler und Ende gelöscht. */
export function nimmLaufWiederAuf(db: Datenbank, nr: number): void {
  db.prepare(`UPDATE workflow_laeufe SET status = 'laeuft', fehler = NULL, ergebnis = NULL, beendet_am = NULL WHERE nr = ?`).run(nr);
}

// ---------------------------------------------------------------------------------------------
// Protokoll
// ---------------------------------------------------------------------------------------------

interface SchrittZeile {
  nr: number;
  schluessel: string;
  schritt_id: string;
  art: string;
  titel: string;
  durchlauf: string;
  tiefe: number;
  status: SchrittStatus;
  eingabe: string | null;
  ergebnis: string | null;
  meldung: string | null;
  aufgabe_id: string | null;
  gestartet_am: string;
  beendet_am: string | null;
  fehler_art: FehlerArt | null;
  roh: string | null;
  versuche: number;
}

function schrittAusZeile(zeile: SchrittZeile): LaufSchritt {
  return {
    nr: zeile.nr,
    schluessel: zeile.schluessel,
    knotenId: zeile.schritt_id,
    typ: zeile.art,
    name: zeile.titel,
    durchlauf: zeile.durchlauf,
    ebene: zeile.tiefe,
    status: zeile.status,
    fehlerArt: zeile.fehler_art,
    eingabe: json(zeile.eingabe),
    ergebnis: json(zeile.ergebnis),
    roh: json(zeile.roh),
    meldung: zeile.meldung,
    versuche: zeile.versuche,
    aufgabeId: zeile.aufgabe_id,
    gestartetAm: zeile.gestartet_am,
    beendetAm: zeile.beendet_am,
  };
}

export function holeSchritte(db: Datenbank, laufNr: number): LaufSchritt[] {
  const zeilen = db.prepare(`SELECT * FROM workflow_schritte WHERE lauf_nr = ? ORDER BY nr`).all(laufNr) as unknown as SchrittZeile[];
  return zeilen.map(schrittAusZeile);
}

export function holeSchritt(db: Datenbank, laufNr: number, schluessel: string): LaufSchritt | null {
  const zeile = db.prepare(`SELECT * FROM workflow_schritte WHERE lauf_nr = ? AND schluessel = ?`).get(laufNr, schluessel) as SchrittZeile | undefined;
  return zeile ? schrittAusZeile(zeile) : null;
}

/** Die Aufträge eines Orchestrators (Schlüssel "<basis>/auftrag<n>"), in der Reihenfolge, in der er sie erteilt hat. */
export function holeAuftraege(db: Datenbank, laufNr: number, basis: string): LaufSchritt[] {
  const zeilen = db
    .prepare(`SELECT * FROM workflow_schritte WHERE lauf_nr = ? AND art = 'auftrag' AND substr(schluessel, 1, ?) = ? ORDER BY nr`)
    .all(laufNr, basis.length + 1, `${basis}/`) as unknown as SchrittZeile[];
  // Nur die eigenen: Aufträge beauftragter Orchestratoren liegen eine Ebene tiefer ("<basis>/auftrag1/auftrag2")
  return zeilen.map(schrittAusZeile).filter((s) => istDirektUnter(s.schluessel, basis));
}

/** Liegt die Zeile direkt unter `basis` (nicht unter einem Auftrag darunter)? */
export const istDirektUnter = (schluessel: string, basis: string): boolean =>
  schluessel.startsWith(`${basis}/`) && !schluessel.slice(basis.length + 1).includes("/");

export interface SchrittBeginn {
  knotenId: string;
  typ: string;
  name: string;
  durchlauf: string;
  ebene: number;
  eingabe?: unknown;
}

/**
 * Der Schritt beginnt. Gab es ihn an dieser Stelle schon (Fortsetzen), behält die Zeile ihren Platz,
 * ihre Eingabe, ihre Aufgabe (die Sitzung macht dort weiter) und ein schon gemeldetes Ergebnis.
 */
export function beginneSchritt(db: Datenbank, laufNr: number, schluessel: string, beginn: SchrittBeginn): void {
  db.prepare(
    `INSERT INTO workflow_schritte (lauf_nr, schluessel, schritt_id, art, titel, durchlauf, tiefe, status, eingabe, gestartet_am, versuche)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'laeuft', ?, ?, 0)
     ON CONFLICT (lauf_nr, schluessel) DO UPDATE SET status = 'laeuft', meldung = NULL, fehler_art = NULL, beendet_am = NULL,
       titel = excluded.titel, eingabe = COALESCE(excluded.eingabe, eingabe)`,
  ).run(
    laufNr,
    schluessel,
    beginn.knotenId,
    beginn.typ,
    beginn.name,
    beginn.durchlauf,
    beginn.ebene,
    beginn.eingabe === undefined ? null : JSON.stringify(beginn.eingabe),
    new Date().toISOString(),
  );
}

export interface SchrittAngaben {
  eingabe?: unknown;
  aufgabeId?: string;
  status?: SchrittStatus;
  meldung?: string;
  /** Zwischenergebnis, z. B. ein gültig gemeldetes Ergebnis, bevor die Sitzung zu Ende ist */
  ergebnis?: unknown;
  roh?: unknown;
  versuche?: number;
}

/** Ergänzt, was während des Schritts bekannt wird. */
export function vermerkeImSchritt(db: Datenbank, laufNr: number, schluessel: string, angaben: SchrittAngaben): void {
  const { eingabe, aufgabeId, status, meldung, ergebnis, roh, versuche } = angaben;
  db.prepare(
    `UPDATE workflow_schritte SET eingabe = COALESCE(?, eingabe), aufgabe_id = COALESCE(?, aufgabe_id), status = COALESCE(?, status),
       meldung = COALESCE(?, meldung), ergebnis = COALESCE(?, ergebnis), roh = COALESCE(?, roh), versuche = COALESCE(?, versuche)
     WHERE lauf_nr = ? AND schluessel = ?`,
  ).run(
    eingabe === undefined ? null : JSON.stringify(eingabe),
    aufgabeId ?? null,
    status ?? null,
    meldung ?? null,
    ergebnis === undefined ? null : JSON.stringify(ergebnis),
    roh === undefined ? null : JSON.stringify(roh),
    versuche ?? null,
    laufNr,
    schluessel,
  );
}

export function beendeSchritt(
  db: Datenbank,
  laufNr: number,
  schluessel: string,
  ende: { status: SchrittStatus; ergebnis?: unknown; meldung?: string | null; fehlerArt?: FehlerArt | null },
): void {
  db.prepare(
    `UPDATE workflow_schritte SET status = ?, ergebnis = COALESCE(?, ergebnis), meldung = COALESCE(?, meldung), fehler_art = ?, beendet_am = ? WHERE lauf_nr = ? AND schluessel = ?`,
  ).run(
    ende.status,
    ende.ergebnis === undefined ? null : JSON.stringify(ende.ergebnis),
    ende.meldung ?? null,
    ende.fehlerArt ?? null,
    new Date().toISOString(),
    laufNr,
    schluessel,
  );
}

/**
 * Zum Wiederholen: löscht die Zeile mit allen Zeilen darunter (Teilausführungen "<schluessel>[i]",
 * Aufträge "<schluessel>/auftrag<n>"). Beim nächsten Durchgang entstehen sie neu, in neuen Sitzungen.
 */
export function loescheSchritt(db: Datenbank, laufNr: number, schluessel: string): void {
  db.prepare(
    `DELETE FROM workflow_schritte WHERE lauf_nr = ? AND (schluessel = ? OR substr(schluessel, 1, ?) = ? OR substr(schluessel, 1, ?) = ?)`,
  ).run(laufNr, schluessel, schluessel.length + 1, `${schluessel}[`, schluessel.length + 1, `${schluessel}/`);
}

/** Zum Wiederholen: Der Baustein gilt wieder als offen; seine fertigen Teilausführungen bleiben. */
export function oeffneSchritt(db: Datenbank, laufNr: number, schluessel: string): void {
  db.prepare(`UPDATE workflow_schritte SET status = 'abgebrochen', fehler_art = NULL, meldung = 'Wird wiederholt.', beendet_am = NULL WHERE lauf_nr = ? AND schluessel = ?`).run(
    laufNr,
    schluessel,
  );
}

/** Beim Unterbrechen: Was gerade lief oder wartete, gilt als abgebrochen und macht beim Fortsetzen weiter. */
export function brecheOffeneSchritteAb(db: Datenbank, laufNr: number, meldung: string): void {
  db.prepare(
    `UPDATE workflow_schritte SET status = 'abgebrochen', fehler_art = 'abbruch', meldung = ?, beendet_am = ? WHERE lauf_nr = ? AND status IN ('laeuft', 'wartet')`,
  ).run(meldung, new Date().toISOString(), laufNr);
}
