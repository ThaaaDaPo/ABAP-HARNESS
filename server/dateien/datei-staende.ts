// Welche Dateien der Agent in einem Chat angelegt oder geändert hat – für die Spalte rechts im Chat.
// Bevor er eine Datei zum ersten Mal schreibt, merkt sich die App ihren Stand (die Laufzeit meldet das vor
// dem Schreiben, siehe vorSchreiben in laufzeit.ts). Nachher ist immer der Stand jetzt auf der Platte –
// so braucht es keinen zweiten Haken nach dem Schreiben, und spätere Änderungen sieht man auch.
import fs from "node:fs";
import path from "node:path";
import type { DateiStand, DateiVergleich } from "../../gemeinsam/typen.ts";
import { vergleicheZeilen } from "../../gemeinsam/zeilenvergleich.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { Fehler } from "../fehler.ts";
import { officeText } from "./office.ts";
import { istZip } from "./zip.ts";

/** Größere Dateien werden nicht als Text gemerkt und nicht verglichen */
const maxBytes = 2 * 1024 * 1024;

/** Pfad relativ zum Arbeitsordner mit /, oder null, wenn er nicht darin liegt */
export function relativImOrdner(arbeitsordner: string, pfad: string): string | null {
  const relativ = path.relative(path.resolve(arbeitsordner), path.resolve(arbeitsordner, pfad));
  if (!relativ || relativ.startsWith("..") || path.isAbsolute(relativ)) return null;
  return relativ.split(path.sep).join("/");
}

/**
 * Inhalt als Text; null, wenn es die Datei nicht gibt, sie zu groß ist oder nicht wie Text aussieht.
 * Word, Excel & Co. (E-161): der ausgelesene Text – so lassen sie sich ansehen und vergleichen.
 */
function leseText(absolut: string): string | null {
  try {
    const info = fs.statSync(absolut);
    if (!info.isFile() || info.size > maxBytes) return null;
    const daten = fs.readFileSync(absolut);
    if (istZip(daten)) return officeText(daten)?.text ?? null;
    if (daten.includes(0)) return null;
    return daten.toString("utf8");
  } catch {
    return null;
  }
}

/**
 * Vor dem Schreiben: Stand merken, falls die Datei in diesem Chat noch nicht geändert wurde. Gibt den
 * relativen Pfad zurück, wenn die Datei im Arbeitsordner liegt (sonst null – dann lehnt die Laufzeit ohnehin ab).
 */
export function merkeVorher(db: Datenbank, aufgabeId: string, arbeitsordner: string, pfad: string): string | null {
  const relativ = relativImOrdner(arbeitsordner, pfad);
  if (!relativ) return null;
  const absolut = path.resolve(arbeitsordner, relativ);
  const jetzt = new Date().toISOString();
  const bekannt = db.prepare(`SELECT 1 FROM datei_staende WHERE aufgabe_id = ? AND pfad = ?`).get(aufgabeId, relativ);
  if (bekannt) {
    db.prepare(`UPDATE datei_staende SET geaendert_am = ? WHERE aufgabe_id = ? AND pfad = ?`).run(jetzt, aufgabeId, relativ);
    return relativ;
  }
  const neu = !fs.existsSync(absolut);
  db.prepare(`INSERT INTO datei_staende (aufgabe_id, pfad, neu, vorher, geaendert_am) VALUES (?, ?, ?, ?, ?)`).run(
    aufgabeId,
    relativ,
    neu ? 1 : 0,
    neu ? null : leseText(absolut),
    jetzt,
  );
  return relativ;
}

/** Der Umbruch am Dateiende ist keine eigene Zeile – sonst zählte eine neue Datei eine Zeile zu viel */
const ohneSchlussUmbruch = (text: string) => (text.endsWith("\n") ? text.slice(0, -1) : text);

interface Zeile {
  pfad: string;
  neu: number;
  vorher: string | null;
  geaendert_am: string;
}

/** Alle Dateien, die der Agent in diesem Chat geändert hat – zuletzt geänderte zuerst */
export function holeDateiStaende(db: Datenbank, aufgabeId: string, arbeitsordner: string): DateiStand[] {
  const zeilen = db.prepare(`SELECT * FROM datei_staende WHERE aufgabe_id = ? ORDER BY geaendert_am DESC`).all(aufgabeId) as unknown as Zeile[];
  return zeilen.map((z) => {
    const absolut = path.resolve(arbeitsordner, z.pfad);
    const geloescht = !fs.existsSync(absolut);
    const nachher = geloescht ? "" : leseText(absolut);
    const vorher = z.neu ? "" : z.vorher;
    let rein: number | null = null;
    let raus: number | null = null;
    if (vorher !== null && nachher !== null) {
      rein = 0;
      raus = 0;
      for (const s of vergleicheZeilen(ohneSchlussUmbruch(vorher), ohneSchlussUmbruch(nachher))) {
        if (s.art === "rein") rein++;
        else if (s.art === "raus") raus++;
      }
    }
    return { pfad: z.pfad, neu: z.neu === 1, geloescht, rein, raus, geaendertAm: z.geaendert_am };
  });
}

/** Vorher und nachher einer geänderten Datei */
export function holeDateiVergleich(db: Datenbank, aufgabeId: string, arbeitsordner: string, pfad: string): DateiVergleich {
  const z = db.prepare(`SELECT * FROM datei_staende WHERE aufgabe_id = ? AND pfad = ?`).get(aufgabeId, pfad) as unknown as Zeile | undefined;
  if (!z) throw new Fehler(404, "Diese Datei hat der Agent in diesem Chat nicht geändert.");
  return { pfad: z.pfad, vorher: z.neu ? null : z.vorher, nachher: leseText(path.resolve(arbeitsordner, z.pfad)) };
}

/** Eine Datei im Arbeitsordner zum Herunterladen (bereitgestellt oder geändert) – nie außerhalb */
export function dateiImArbeitsordner(arbeitsordner: string, pfad: string): string {
  const relativ = relativImOrdner(arbeitsordner, pfad);
  const absolut = relativ ? path.resolve(arbeitsordner, relativ) : "";
  if (!relativ || !fs.existsSync(absolut) || !fs.statSync(absolut).isFile()) throw new Fehler(404, "Datei nicht gefunden.");
  return absolut;
}
