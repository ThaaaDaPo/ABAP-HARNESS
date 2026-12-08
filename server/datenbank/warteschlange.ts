// Warteschlange: Arbeit, die für einen Chat ansteht. Chats laufen gleichzeitig (E-57), aber in einem
// Chat immer nur ein Lauf: Was kommt, während er läuft (z. B. Fortsetzung aus dem Postfach), wartet hier.
import type { LaufQuelle } from "../chat/modell-regel.ts";
import type { Datenbank } from "./datenbank.ts";

interface Zeile {
  nr: number;
  aufgabe_id: string;
  text: string;
  aus_postfach: number;
  /** JSON-Liste absoluter Pfade */
  bilder: string;
  quelle: LaufQuelle;
}

/**
 * aus Postfach: Fortsetzung nach einer Postfach-Aktion (nur noch zur Unterscheidung gespeichert).
 * bilder: angehängte Bilder, die mit der Nachricht ans Modell gehen.
 * quelle: "sprache", wenn der Sprachassistent die Nachricht übergeben hat.
 */
export function reiheEin(db: Datenbank, aufgabeId: string, text: string, ausPostfach: boolean, bilder: string[] = [], quelle: LaufQuelle = ""): void {
  db.prepare(`INSERT INTO warteschlange (aufgabe_id, text, aus_postfach, bilder, quelle, erstellt_am) VALUES (?, ?, ?, ?, ?, ?)`).run(
    aufgabeId,
    text,
    ausPostfach ? 1 : 0,
    JSON.stringify(bilder),
    quelle,
    new Date().toISOString(),
  );
}

function zeilenDer(db: Datenbank, aufgabeId: string): Zeile[] {
  return db.prepare(`SELECT * FROM warteschlange WHERE aufgabe_id = ? ORDER BY nr`).all(aufgabeId) as unknown as Zeile[];
}

/** Die Aufgabe ist eingereiht und kommt dran, sobald der Agent frei ist. */
export function stehtAn(db: Datenbank, aufgabeId: string): boolean {
  return zeilenDer(db, aufgabeId).length > 0;
}

export function entferne(db: Datenbank, aufgabeId: string): void {
  db.prepare(`DELETE FROM warteschlange WHERE aufgabe_id = ?`).run(aufgabeId);
}

/**
 * Nimmt die nächste Aufgabe, die jetzt weitergehen kann, aus der Warteschlange – mit allem, was
 * für sie ansteht, zu einer Nachricht zusammengefasst. So bekommt der Agent z. B. die Ergebnisse
 * von zwei Freigaben in einem Lauf statt in zweien. `laufend`: Chats mit laufendem Lauf, die
 * kommen erst danach dran. Null, wenn nichts ansteht. Die Quelle ist die der ersten Nachricht – sie hat den Lauf ausgelöst.
 */
export function nimmNaechste(
  db: Datenbank,
  laufend: ReadonlySet<string> = new Set(),
): { aufgabeId: string; text: string; bilder: string[]; quelle: LaufQuelle } | null {
  const zeilen = db.prepare(`SELECT * FROM warteschlange ORDER BY nr`).all() as unknown as Zeile[];

  const geprueft = new Set<string>();
  for (const zeile of zeilen) {
    if (geprueft.has(zeile.aufgabe_id) || laufend.has(zeile.aufgabe_id)) continue;
    geprueft.add(zeile.aufgabe_id);

    const eigene = zeilen.filter((z) => z.aufgabe_id === zeile.aufgabe_id);

    entferne(db, zeile.aufgabe_id);
    return {
      aufgabeId: zeile.aufgabe_id,
      text: eigene.map((z) => z.text).join("\n\n"),
      bilder: eigene.flatMap((z) => JSON.parse(z.bilder) as string[]),
      quelle: zeile.quelle,
    };
  }
  return null;
}
