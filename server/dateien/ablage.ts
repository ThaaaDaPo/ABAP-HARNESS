// Angehängte Dateien im Arbeitsordner der Aufgabe ablegen: Original unter eingaben/<name>, daneben der
// ausgelesene Text als <name>.txt (wenn die Datei selbst kein Text ist). So kann der Agent beides mit
// seinen Datei-Werkzeugen öffnen, und die Dateien bleiben nach dem Chat erhalten.
import fs from "node:fs";
import path from "node:path";
import type { AngehaengteDatei, HochgeladeneDatei } from "../../gemeinsam/typen.ts";
import { Fehler } from "../fehler.ts";
import { leseInhalt } from "./auslesen.ts";

/** Größte Datei (Bytes), alle Dateien einer Nachricht bzw. eines Starts zusammen, und wie viele höchstens */
export const maxDateiBytes = 25 * 1024 * 1024;
export const maxGesamtBytes = 60 * 1024 * 1024;
export const maxDateien = 10;

export interface Abgelegt {
  datei: AngehaengteDatei;
  /** Der ausgelesene Text (auch bei Textdateien), null wenn keiner */
  text: string | null;
  /** Absoluter Pfad, wenn die Datei als Bild ans Modell geht */
  bild: string | null;
}

/** Dateiname ohne Pfad und ohne Zeichen, die Windows nicht mag */
export function sichererName(name: string): string {
  const ohnePfad = name.split(/[\\/]/).pop() ?? "";
  const sauber = ohnePfad
    .replace(/[<>:"|?*\u0000-\u001f]/g, "_")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 120);
  return sauber || "datei";
}

/** Freier Name im Ordner: bericht.docx, bericht-2.docx, … */
function freierName(ordner: string, name: string): string {
  const { name: stamm, ext } = path.parse(name);
  let kandidat = name;
  for (let i = 2; fs.existsSync(path.join(ordner, kandidat)) || fs.existsSync(path.join(ordner, `${kandidat}.txt`)); i++) kandidat = `${stamm}-${i}${ext}`;
  return kandidat;
}

/** Wandelt Base64 aus dem Browser um und prüft die Größe. */
export function entpacke(dateien: unknown): { name: string; daten: Buffer }[] {
  if (dateien === undefined || dateien === null) return [];
  if (!Array.isArray(dateien)) throw new Fehler(400, "Dateien müssen als Liste kommen.");
  if (dateien.length > maxDateien) throw new Fehler(400, `Höchstens ${maxDateien} Dateien auf einmal.`);
  const ergebnis = dateien.map((roh: Partial<HochgeladeneDatei>) => {
    if (typeof roh?.name !== "string" || typeof roh.base64 !== "string") throw new Fehler(400, "Jede Datei braucht Name und Inhalt.");
    const daten = Buffer.from(roh.base64, "base64");
    if (daten.length > maxDateiBytes) throw new Fehler(400, `${roh.name} ist zu groß (höchstens ${maxDateiBytes / 1024 / 1024} MB).`);
    return { name: roh.name, daten };
  });
  if (ergebnis.reduce((summe, d) => summe + d.daten.length, 0) > maxGesamtBytes) {
    throw new Fehler(400, `Zusammen sind die Dateien zu groß (höchstens ${maxGesamtBytes / 1024 / 1024} MB).`);
  }
  return ergebnis;
}

/**
 * Legt die Datei unter <arbeitsordner>/eingaben/ ab und liest ihren Text aus. `unterordner`: anderer Ordner,
 * z. B. quellen/ im Projektordner.
 */
export async function legeDateiAb(arbeitsordner: string, name: string, daten: Buffer, unterordner = "eingaben"): Promise<Abgelegt> {
  const ordner = path.join(arbeitsordner, unterordner);
  fs.mkdirSync(ordner, { recursive: true });
  const dateiname = freierName(ordner, sichererName(name));
  const ziel = path.join(ordner, dateiname);
  fs.writeFileSync(ziel, daten);

  const inhalt = await leseInhalt(dateiname, daten);
  let textPfad: string | null = null;
  if (inhalt.text !== null && inhalt.art !== "text") {
    fs.writeFileSync(`${ziel}.txt`, inhalt.text, "utf8");
    textPfad = `${unterordner}/${dateiname}.txt`;
  }
  return {
    datei: {
      name: dateiname,
      groesse: daten.length,
      art: inhalt.art,
      pfad: `${unterordner}/${dateiname}`,
      textPfad,
      zeichen: inhalt.text?.length ?? null,
      bildFuersModell: inhalt.bildFuersModell,
      hinweis: inhalt.hinweis,
    },
    text: inhalt.text,
    bild: inhalt.bildFuersModell ? ziel : null,
  };
}

/** Pfad einer abgelegten Datei zum Herunterladen – nur innerhalb von eingaben/ des Arbeitsordners. */
export function abgelegteDatei(arbeitsordner: string, pfad: string): string {
  const ordner = path.join(arbeitsordner, "eingaben");
  const absolut = path.resolve(arbeitsordner, pfad);
  const rel = path.relative(ordner, absolut);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel) || !fs.existsSync(absolut)) throw new Fehler(404, "Datei nicht gefunden.");
  return absolut;
}
