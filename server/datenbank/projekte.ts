// Projekte lesen, schreiben und löschen. Das Gedächtnis (Markdown-Dateien) liegt nicht hier,
// sondern im Projektordner (server/projekte/projekt-ordner.ts).
import { randomUUID } from "node:crypto";
import type { Projekt, ProjektDaten } from "../../gemeinsam/projekt.ts";
import type { Datenbank } from "./datenbank.ts";

interface ProjektZeile {
  id: string;
  name: string;
  beschreibung: string;
  instructions: string;
  erstellt_am: string;
}

function ausZeile(zeile: ProjektZeile): Projekt {
  return { id: zeile.id, name: zeile.name, beschreibung: zeile.beschreibung, instructions: zeile.instructions, erstelltAm: zeile.erstellt_am };
}

/** Neueste zuerst – wie die Chats */
export function holeAlleProjekte(db: Datenbank): Projekt[] {
  const zeilen = db.prepare(`SELECT * FROM projekte ORDER BY erstellt_am DESC`).all() as unknown as ProjektZeile[];
  return zeilen.map(ausZeile);
}

export function holeProjekt(db: Datenbank, id: string): Projekt | null {
  const zeile = db.prepare(`SELECT * FROM projekte WHERE id = ?`).get(id) as ProjektZeile | undefined;
  return zeile ? ausZeile(zeile) : null;
}

export function legeProjektAn(db: Datenbank, daten: ProjektDaten): Projekt {
  const id = randomUUID();
  db.prepare(`INSERT INTO projekte (id, name, beschreibung, instructions, erstellt_am) VALUES (?, ?, ?, ?, ?)`).run(
    id,
    daten.name,
    daten.beschreibung,
    daten.instructions,
    new Date().toISOString(),
  );
  return holeProjekt(db, id)!;
}

export function aendereProjekt(db: Datenbank, id: string, daten: ProjektDaten): void {
  db.prepare(`UPDATE projekte SET name = ?, beschreibung = ?, instructions = ? WHERE id = ?`).run(daten.name, daten.beschreibung, daten.instructions, id);
}

/** Löscht das Projekt. Chats und Ordner räumt der Projekt-Dienst vorher weg. */
export function loescheProjekt(db: Datenbank, id: string): void {
  db.prepare(`DELETE FROM projekte WHERE id = ?`).run(id);
}

