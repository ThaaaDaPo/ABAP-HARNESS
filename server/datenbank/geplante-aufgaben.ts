// Geplante Aufgaben und ihre Läufe lesen, schreiben und löschen. Was ein Lauf tut, steht in seiner
// Aufgabe (Herkunft "geplant"); hier steht nur, zu welcher geplanten Aufgabe er gehört und wer ihn startete.
import { randomUUID } from "node:crypto";
import type { GeplantAusloeser, GeplanteAufgabeDaten, GeplanterZeitplan } from "../../gemeinsam/geplant.ts";
import type { ModellWahl } from "../../gemeinsam/typen.ts";
import type { Datenbank } from "./datenbank.ts";

interface GeplantZeile {
  id: string;
  name: string;
  prompt: string;
  agent_id: string;
  modell: string;
  denkaufwand: string;
  kontext: ModellWahl["kontext"];
  projekt_id: string | null;
  zeitplan: string;
  gesperrte_tools: string;
  aktiv: number;
  hinweis: string;
  erstellt_am: string;
}

/** Wie gespeichert – ohne das, was erst beim Lesen dazukommt (nächste Ausführung, letzter Lauf) */
export interface GeplantGespeichert extends GeplanteAufgabeDaten {
  id: string;
  hinweis: string;
  erstelltAm: string;
}

function ausZeile(zeile: GeplantZeile): GeplantGespeichert {
  return {
    id: zeile.id,
    name: zeile.name,
    prompt: zeile.prompt,
    agentId: zeile.agent_id,
    modellWahl: { modell: zeile.modell, denkaufwand: zeile.denkaufwand, kontext: zeile.kontext },
    projektId: zeile.projekt_id,
    zeitplan: JSON.parse(zeile.zeitplan) as GeplanterZeitplan,
    gesperrteTools: JSON.parse(zeile.gesperrte_tools) as string[],
    aktiv: zeile.aktiv === 1,
    hinweis: zeile.hinweis,
    erstelltAm: zeile.erstellt_am,
  };
}

/** Neueste zuerst */
export function holeAlleGeplanten(db: Datenbank): GeplantGespeichert[] {
  return (db.prepare(`SELECT * FROM geplante_aufgaben ORDER BY erstellt_am DESC`).all() as unknown as GeplantZeile[]).map(ausZeile);
}

export function holeGeplante(db: Datenbank, id: string): GeplantGespeichert | null {
  const zeile = db.prepare(`SELECT * FROM geplante_aufgaben WHERE id = ?`).get(id) as GeplantZeile | undefined;
  return zeile ? ausZeile(zeile) : null;
}

export function legeGeplanteAn(db: Datenbank, daten: GeplanteAufgabeDaten): GeplantGespeichert {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO geplante_aufgaben (id, name, prompt, agent_id, modell, denkaufwand, kontext, projekt_id, zeitplan, gesperrte_tools, aktiv, erstellt_am)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, ...werte(daten), new Date().toISOString());
  return holeGeplante(db, id)!;
}

/** Geändert: Der Hinweis von früher gilt nicht mehr. */
export function aendereGeplante(db: Datenbank, id: string, daten: GeplanteAufgabeDaten): void {
  db.prepare(
    `UPDATE geplante_aufgaben SET name = ?, prompt = ?, agent_id = ?, modell = ?, denkaufwand = ?, kontext = ?, projekt_id = ?, zeitplan = ?, gesperrte_tools = ?, aktiv = ?, hinweis = ''
     WHERE id = ?`,
  ).run(...werte(daten), id);
}

function werte(d: GeplanteAufgabeDaten) {
  return [d.name, d.prompt, d.agentId, d.modellWahl.modell, d.modellWahl.denkaufwand, d.modellWahl.kontext, d.projektId, JSON.stringify(d.zeitplan), JSON.stringify(d.gesperrteTools), d.aktiv ? 1 : 0] as const;
}

export function setzeAktiv(db: Datenbank, id: string, aktiv: boolean): void {
  db.prepare(`UPDATE geplante_aufgaben SET aktiv = ? WHERE id = ?`).run(aktiv ? 1 : 0, id);
}

export function setzeHinweis(db: Datenbank, id: string, hinweis: string): void {
  db.prepare(`UPDATE geplante_aufgaben SET hinweis = ? WHERE id = ?`).run(hinweis, id);
}

/** Löscht nur die Zeilen; die Läufe (Aufgaben) löscht vorher der Dienst mit ihren Arbeitsordnern. */
export function loescheGeplante(db: Datenbank, id: string): void {
  db.prepare(`DELETE FROM geplante_laeufe WHERE geplant_id = ?`).run(id);
  db.prepare(`DELETE FROM geplante_aufgaben WHERE id = ?`).run(id);
}

// ---------------------------------------------------------------------------------------------
// Läufe
// ---------------------------------------------------------------------------------------------

export interface LaufZeile {
  aufgabeId: string;
  geplantId: string;
  ausloeser: GeplantAusloeser;
  gestartetAm: string;
  /** Hat David die Ausgabe gesehen? */
  gesehen: boolean;
}

export function vermerkeLauf(db: Datenbank, aufgabeId: string, geplantId: string, ausloeser: GeplantAusloeser): void {
  db.prepare(`INSERT INTO geplante_laeufe (aufgabe_id, geplant_id, ausloeser, gestartet_am, gesehen) VALUES (?, ?, ?, ?, 0)`).run(
    aufgabeId,
    geplantId,
    ausloeser,
    new Date().toISOString(),
  );
}

const laufSpalten = `l.aufgabe_id AS aufgabeId, l.geplant_id AS geplantId, l.ausloeser, l.gestartet_am AS gestartetAm, l.gesehen`;

type LaufRoh = Omit<LaufZeile, "gesehen"> & { gesehen: number };

function laufAusZeile(zeile: LaufRoh): LaufZeile {
  return { ...zeile, gesehen: zeile.gesehen === 1 };
}

/** Neueste zuerst, höchstens `anzahl`. Nur Läufe, deren Aufgabe es noch gibt (z. B. nicht mit einem Projekt gelöscht). */
export function holeLaeufe(db: Datenbank, geplantId: string, anzahl = -1): LaufZeile[] {
  return (
    db
      .prepare(
        `SELECT ${laufSpalten} FROM geplante_laeufe l JOIN aufgaben a ON a.id = l.aufgabe_id WHERE l.geplant_id = ? ORDER BY l.gestartet_am DESC, l.rowid DESC LIMIT ?`,
      )
      .all(geplantId, anzahl) as unknown as LaufRoh[]
  ).map(laufAusZeile);
}

export function holeLauf(db: Datenbank, aufgabeId: string): LaufZeile | null {
  const zeile = db.prepare(`SELECT ${laufSpalten} FROM geplante_laeufe l WHERE l.aufgabe_id = ?`).get(aufgabeId) as unknown as LaufRoh | undefined;
  return zeile ? laufAusZeile(zeile) : null;
}

/** Ein Lauf ist beendet, wenn seine Aufgabe weder arbeitet, eingereiht ist noch auf David wartet */
const beendetSql = `a.status NOT IN ('arbeitet', 'eingereiht', 'wartet')`;

/** Beendete Läufe, deren Ausgabe David noch nicht gesehen hat */
export function zaehleNeue(db: Datenbank, geplantId?: string): number {
  const zeile = db
    .prepare(
      `SELECT COUNT(*) AS anzahl FROM geplante_laeufe l JOIN aufgaben a ON a.id = l.aufgabe_id
       WHERE l.gesehen = 0 AND ${beendetSql}${geplantId ? " AND l.geplant_id = ?" : ""}`,
    )
    .get(...(geplantId ? [geplantId] : [])) as { anzahl: number };
  return zeile.anzahl;
}

/** David hat die Läufe der Aufgabe angesehen: Alle beendeten gelten als gesehen. Liefert, wie viele es waren. */
export function markiereGesehen(db: Datenbank, geplantId: string): number {
  return Number(
    db
      .prepare(
        `UPDATE geplante_laeufe SET gesehen = 1 WHERE geplant_id = ? AND gesehen = 0
         AND aufgabe_id IN (SELECT a.id FROM aufgaben a WHERE ${beendetSql})`,
      )
      .run(geplantId).changes,
  );
}

/** Beendete Läufe aller geplanten Aufgaben, neueste zuerst, mit dem Namen ihrer Aufgabe – für „Fertig“ im Postfach */
export function holeBeendeteLaeufe(db: Datenbank, anzahl: number): (LaufZeile & { name: string })[] {
  const zeilen = db
    .prepare(
      `SELECT ${laufSpalten}, g.name FROM geplante_laeufe l JOIN aufgaben a ON a.id = l.aufgabe_id JOIN geplante_aufgaben g ON g.id = l.geplant_id
       WHERE ${beendetSql} ORDER BY l.gestartet_am DESC, l.rowid DESC LIMIT ?`,
    )
    .all(anzahl) as unknown as (LaufRoh & { name: string })[];
  return zeilen.map((z) => ({ ...laufAusZeile(z), name: z.name }));
}

/** Einen beendeten Lauf als gesehen vermerken (bzw. alle, ohne `aufgabeId`). Liefert die Anzahl. */
export function markiereLaufGesehen(db: Datenbank, aufgabeId?: string): number {
  return Number(
    db
      .prepare(
        `UPDATE geplante_laeufe SET gesehen = 1 WHERE gesehen = 0${aufgabeId ? " AND aufgabe_id = ?" : ""}
         AND aufgabe_id IN (SELECT a.id FROM aufgaben a WHERE ${beendetSql})`,
      )
      .run(...(aufgabeId ? [aufgabeId] : [])).changes,
  );
}

export function loescheLaufZeile(db: Datenbank, aufgabeId: string): void {
  db.prepare(`DELETE FROM geplante_laeufe WHERE aufgabe_id = ?`).run(aufgabeId);
}

/** Arbeitet ein Lauf noch, ist er eingereiht oder wartet er auf eine Freigabe? Dann startet der Zeitplan keinen weiteren. */
export function hatOffenenLauf(db: Datenbank, geplantId: string): boolean {
  return !!db
    .prepare(
      `SELECT 1 FROM geplante_laeufe l JOIN aufgaben a ON a.id = l.aufgabe_id
       WHERE l.geplant_id = ? AND a.status IN ('arbeitet', 'eingereiht', 'wartet')`,
    )
    .get(geplantId);
}

export function zaehleLaeufe(db: Datenbank, geplantId: string): number {
  return (
    db.prepare(`SELECT COUNT(*) AS anzahl FROM geplante_laeufe l JOIN aufgaben a ON a.id = l.aufgabe_id WHERE l.geplant_id = ?`).get(geplantId) as {
      anzahl: number;
    }
  ).anzahl;
}
