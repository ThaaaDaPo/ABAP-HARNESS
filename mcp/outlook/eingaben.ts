// Prüft, was der Agent einem Tool mitgibt, bevor es an Outlook geht. Die Meldungen sind für den Agenten
// geschrieben: was nicht stimmt und wie es richtig geht.
import fs from "node:fs";
import path from "node:path";
import { ToolFehler } from "../gemeinsam/mini-server.ts";
import type { OutlookGegenstelle } from "./gegenstelle.ts";

export interface OutlookKontext {
  gegenstelle: OutlookGegenstelle;
  /** Arbeitsordner der Aufgabe: Anhänge zum Senden kommen von hier, gespeicherte Anhänge landen hier */
  arbeitsordner: string;
}

export const text = (wert: unknown): string => (wert === undefined || wert === null ? "" : String(wert)).trim();

export function pflicht(wert: unknown, feld: string): string {
  const inhalt = text(wert);
  if (!inhalt) throw new ToolFehler(`Bitte ${feld} angeben.`);
  return inhalt;
}

/** Eine Liste aus einem Array oder aus Text mit ; bzw. , getrennt (Modelle schreiben beides) */
export function liste(wert: unknown): string[] {
  if (wert === undefined || wert === null || wert === "") return [];
  const roh = Array.isArray(wert) ? wert.map(String) : String(wert).split(/[;,]/);
  return roh.map((eintrag) => eintrag.trim()).filter(Boolean);
}

/** Wie liste, aber null, wenn nichts angegeben ist (= nicht ändern). [] bleibt [] (= alles entfernen). */
export function listeOderNull(wert: unknown): string[] | null {
  if (wert === undefined || wert === null) return null;
  return liste(wert);
}

export function zahl(wert: unknown, feld: string, min: number, max: number, standard: number): number;
export function zahl(wert: unknown, feld: string, min: number, max: number, standard: null): number | null;
export function zahl(wert: unknown, feld: string, min: number, max: number, standard: number | null): number | null {
  if (wert === undefined || wert === null || wert === "") return standard;
  const n = Number(wert);
  if (!Number.isInteger(n) || n < min || n > max) throw new ToolFehler(`${feld}: bitte eine ganze Zahl von ${min} bis ${max}.`);
  return n;
}

export function wahl<T extends string>(wert: unknown, erlaubt: readonly T[], feld: string): T | null {
  const inhalt = text(wert);
  if (!inhalt) return null;
  if (!erlaubt.includes(inhalt as T)) throw new ToolFehler(`${feld}: „${inhalt}“ gibt es nicht. Möglich: ${erlaubt.join(", ")}.`);
  return inhalt as T;
}

export function jaNein(wert: unknown): boolean | null {
  if (wert === undefined || wert === null || wert === "") return null;
  if (typeof wert === "boolean") return wert;
  return ["true", "ja", "1"].includes(String(wert).toLowerCase());
}

/** So zeigt der Agent Pfade: relativ zum Arbeitsordner, mit / */
export function anzeigePfad(k: OutlookKontext, absolut: string): string {
  return path.relative(k.arbeitsordner, absolut).split(path.sep).join("/");
}

/**
 * Dateien zum Anhängen: Pfade relativ zum Arbeitsordner (z. B. eingaben/bericht.xlsx). Nur Dateien darin –
 * der Agent soll nichts von anderswo auf dem Rechner verschicken können.
 */
export function anhangPfade(k: OutlookKontext, wert: unknown): string[] {
  const basis = path.resolve(k.arbeitsordner);
  return liste(wert).map((relativ) => {
    const absolut = path.resolve(basis, relativ);
    if (absolut !== basis && !absolut.startsWith(basis + path.sep)) {
      throw new ToolFehler(`Anhang „${relativ}“: Es gehen nur Dateien aus deinem Arbeitsordner (Pfad relativ dazu, z. B. eingaben/bericht.xlsx).`);
    }
    if (!fs.existsSync(absolut) || !fs.statSync(absolut).isFile()) throw new ToolFehler(`Anhang „${relativ}“ gibt es im Arbeitsordner nicht.`);
    return absolut;
  });
}

/** Wohin ein Anhang aus einer Mail gespeichert wird: <arbeitsordner>/outlook/anhaenge/<name>, ohne zu überschreiben */
export function anhangZiel(k: OutlookKontext, name: string): string {
  const ordner = path.join(k.arbeitsordner, "outlook", "anhaenge");
  fs.mkdirSync(ordner, { recursive: true });
  // Zeichen, die Windows in Dateinamen nicht erlaubt
  const sauber = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/^[. ]+|[. ]+$/g, "").slice(0, 150) || "anhang";
  const endung = path.extname(sauber);
  const stamm = sauber.slice(0, sauber.length - endung.length);
  let ziel = path.join(ordner, sauber);
  for (let nr = 2; fs.existsSync(ziel); nr++) ziel = path.join(ordner, `${stamm} (${nr})${endung}`);
  return ziel;
}

export const groesse = (bytes: number) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
