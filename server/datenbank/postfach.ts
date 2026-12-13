// Postfach-Einträge ablegen, lesen und ihren Status ändern.
// Was die Aktionen (freigeben, verwerfen, antworten …) bewirken, steht in server/postfach/.
import type { PostfachArt, PostfachEintrag, PostfachStatus } from "../../gemeinsam/typen.ts";
import type { Datenbank } from "./datenbank.ts";

export interface NeuerEintrag {
  aufgabeId: string;
  art: PostfachArt;
  server: string;
  tool: string;
  argumente: unknown;
  /** Nur bei Meldungen: was das Tool geliefert hat */
  ergebnis?: string;
}

interface PostfachZeile {
  nr: number;
  aufgabe_id: string;
  aufgabe_titel: string;
  art: PostfachArt;
  server: string;
  tool: string;
  argumente: string;
  ergebnis: string | null;
  antwort: string | null;
  status: PostfachStatus;
  erstellt_am: string;
  erledigt_am: string | null;
  workflow_lauf: number | null;
  geplant_id: string | null;
}

/** Diese Status heißen: David muss noch etwas tun. */
export const offeneStatus: PostfachStatus[] = ["offen", "fehlgeschlagen"];

const offenSql = `status IN ('offen', 'fehlgeschlagen')`;

function ausZeile(zeile: PostfachZeile): PostfachEintrag {
  return {
    nr: zeile.nr,
    aufgabeId: zeile.aufgabe_id,
    aufgabeTitel: zeile.aufgabe_titel,
    art: zeile.art,
    server: zeile.server,
    tool: zeile.tool,
    argumente: JSON.parse(zeile.argumente),
    ergebnis: zeile.ergebnis,
    antwort: zeile.antwort,
    status: zeile.status,
    erstelltAm: zeile.erstellt_am,
    erledigtAm: zeile.erledigt_am,
    workflowLauf: zeile.workflow_lauf,
    geplantId: zeile.geplant_id,
  };
}

// geplant_id: Eintrag aus dem Lauf einer geplanten Aufgabe bzw. von einem Agenten, der darin beauftragt wurde
const auswahl = `SELECT p.*, a.titel AS aufgabe_titel, a.workflow_lauf, g.geplant_id FROM postfach p JOIN aufgaben a ON a.id = p.aufgabe_id
  LEFT JOIN geplante_laeufe g ON g.aufgabe_id IN (a.id, a.eltern_aufgabe)`;

/**
 * Wo David einen Eintrag erledigt (E-52, E-68): Einträge aus Chats im Chat, ebenso die der Agenten, die
 * ein Orchestrator im Chat beauftragt hat, und die aus Workflows, die ein Agent im Chat gestartet hat.
 * Alles andere aus Workflows und alles aus geplanten Aufgaben (dort ist David nicht dabei) im Postfach.
 */
const imChatSql = `(a.herkunft = 'chat'
  OR (a.herkunft = 'auftrag' AND NOT EXISTS (SELECT 1 FROM aufgaben e WHERE e.id = a.eltern_aufgabe AND e.herkunft = 'geplant'))
  OR EXISTS (SELECT 1 FROM workflow_laeufe l JOIN aufgaben c ON c.id = l.chat_aufgabe_id WHERE l.nr = a.workflow_lauf AND c.herkunft != 'geplant'))`;

/** Legt den Eintrag ab und gibt seine Nummer zurück. */
export function legeAb(db: Datenbank, eintrag: NeuerEintrag): number {
  // Meldungen aus einem Chat hat David schon live gesehen – sie gelten gleich als zur Kenntnis genommen.
  const status = eintrag.art === "meldung" && kommtAusChat(db, eintrag.aufgabeId) ? "zur_kenntnis" : "offen";
  const ergebnis = db
    .prepare(
      `INSERT INTO postfach (aufgabe_id, art, server, tool, argumente, ergebnis, status, erstellt_am)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      eintrag.aufgabeId,
      eintrag.art,
      eintrag.server,
      eintrag.tool,
      JSON.stringify(eintrag.argumente ?? null),
      eintrag.ergebnis ?? null,
      status,
      new Date().toISOString(),
    );
  return Number(ergebnis.lastInsertRowid);
}

function kommtAusChat(db: Datenbank, aufgabeId: string): boolean {
  return !!db.prepare(`SELECT 1 FROM aufgaben a WHERE a.id = ? AND ${imChatSql}`).get(aufgabeId);
}

/** Offene zuerst, darin die ältesten oben; danach die erledigten, neueste oben. */
const reihenfolge = `ORDER BY CASE WHEN p.${offenSql} THEN 0 ELSE 1 END, CASE WHEN p.${offenSql} THEN p.nr ELSE -p.nr END`;

export function holeAlleEintraege(db: Datenbank): PostfachEintrag[] {
  return (db.prepare(`${auswahl} ${reihenfolge}`).all() as unknown as PostfachZeile[]).map(ausZeile);
}

/** Was ins Postfach gehört: Einträge aus Workflows, die nicht aus einem Chat gestartet wurden (E-52, E-68), und aus geplanten Aufgaben. */
export function holeWorkflowEintraege(db: Datenbank): PostfachEintrag[] {
  return (db.prepare(`${auswahl} WHERE NOT ${imChatSql} ${reihenfolge}`).all() as unknown as PostfachZeile[]).map(ausZeile);
}

/**
 * Einträge eines Chats, in der Reihenfolge, in der sie entstanden sind – samt denen der beauftragten
 * Agenten und der Workflows, die ein Agent in diesem Chat gestartet hat (erledigt David im Chat, E-68).
 */
export function holeEintraegeDerAufgabe(db: Datenbank, aufgabeId: string): PostfachEintrag[] {
  const zeilen = db
    .prepare(
      `${auswahl} WHERE p.aufgabe_id = ? OR a.eltern_aufgabe = ? OR a.workflow_lauf IN (SELECT nr FROM workflow_laeufe WHERE chat_aufgabe_id = ?) ORDER BY p.nr`,
    )
    .all(aufgabeId, aufgabeId, aufgabeId) as unknown as PostfachZeile[];
  return zeilen.map(ausZeile);
}

/** Alle Einträge eines Workflow-Laufs (seiner Agenten und Orchestratoren) – für die Lauf-Ansicht. */
export function holeEintraegeDesLaufs(db: Datenbank, laufNr: number): PostfachEintrag[] {
  return (db.prepare(`${auswahl} WHERE a.workflow_lauf = ? ORDER BY p.nr`).all(laufNr) as unknown as PostfachZeile[]).map(ausZeile);
}

/** Offene Freigaben und Rückfragen eines Laufs einer geplanten Aufgabe, samt der darin beauftragten Agenten */
export function zaehleOffeneDesLaufs(db: Datenbank, aufgabeId: string): number {
  return (
    db
      .prepare(`SELECT COUNT(*) AS anzahl FROM postfach p JOIN aufgaben a ON a.id = p.aufgabe_id WHERE (a.id = ? OR a.eltern_aufgabe = ?) AND p.art != 'meldung' AND p.${offenSql}`)
      .get(aufgabeId, aufgabeId) as { anzahl: number }
  ).anzahl;
}

/** Offene Rückfragen der Aufgabe. Im Chat beantwortet David sie im normalen Eingabefeld. */
export function offeneRueckfragen(db: Datenbank, aufgabeId: string): number[] {
  const zeilen = db.prepare(`SELECT nr FROM postfach WHERE aufgabe_id = ? AND art = 'rueckfrage' AND ${offenSql} ORDER BY nr`).all(aufgabeId) as {
    nr: number;
  }[];
  return zeilen.map((z) => z.nr);
}

export function holeEintrag(db: Datenbank, nr: number): PostfachEintrag | null {
  const zeile = db.prepare(`${auswahl} WHERE p.nr = ?`).get(nr) as PostfachZeile | undefined;
  return zeile ? ausZeile(zeile) : null;
}

/** Offene Einträge im Postfach (Zähler in der Navigation) */
export function zaehleOffene(db: Datenbank): number {
  return (
    db.prepare(`SELECT COUNT(*) AS anzahl FROM postfach p JOIN aufgaben a ON a.id = p.aufgabe_id WHERE NOT ${imChatSql} AND p.${offenSql}`).get() as {
      anzahl: number;
    }
  ).anzahl;
}

/** Offene Freigaben und Rückfragen der Aufgabe – solange es welche gibt, wartet die Aufgabe. */
export function hatOffeneFreigabeOderRueckfrage(db: Datenbank, aufgabeId: string): boolean {
  return !!db.prepare(`SELECT 1 FROM postfach WHERE aufgabe_id = ? AND art != 'meldung' AND ${offenSql}`).get(aufgabeId);
}

export interface Abschluss {
  status: PostfachStatus;
  ergebnis?: string;
  antwort?: string;
}

/** Neuer Status nach einer Aktion. Ergebnis und Antwort bleiben, wenn sie nicht mitkommen. */
export function schliesseAb(db: Datenbank, nr: number, abschluss: Abschluss): void {
  const erledigt = offeneStatus.includes(abschluss.status) ? null : new Date().toISOString();
  db.prepare(
    `UPDATE postfach SET status = ?, ergebnis = COALESCE(?, ergebnis), antwort = COALESCE(?, antwort), erledigt_am = ? WHERE nr = ?`,
  ).run(abschluss.status, abschluss.ergebnis ?? null, abschluss.antwort ?? null, erledigt, nr);
}

export function setzeAntwort(db: Datenbank, nr: number, antwort: string): void {
  db.prepare(`UPDATE postfach SET antwort = ? WHERE nr = ?`).run(antwort, nr);
}
