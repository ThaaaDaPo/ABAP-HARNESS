// Werkzeuge, mit denen Agenten Word-, Excel- und PowerPoint-Dateien erzeugen (E-161, E-169). Sie schreiben in
// den Arbeitsordner und stellen die Datei gleich im Chat zum Download bereit – ein Aufruf statt zwei.
// - word_erstellen:       Markdown → .docx (word-schreiben.ts)
// - excel_erstellen:      Tabellenblätter → .xlsx (excel-schreiben.ts)
// - powerpoint_erstellen: Folien mit Titel und Markdown → .pptx (powerpoint-schreiben.ts)
import fs from "node:fs";
import path from "node:path";
import type { Ereignis } from "../../gemeinsam/typen.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";
import { stelleBereit } from "./bereitstellen.ts";
import { relativImOrdner } from "./datei-staende.ts";
import { tabellenZuXlsx, type Blatt, type Zelle } from "./excel-schreiben.ts";
import { folienZuPptx, type Folie } from "./powerpoint-schreiben.ts";
import { markdownZuDocx } from "./word-schreiben.ts";

export interface OfficeKontext {
  arbeitsordner: string;
  melde: (ereignis: Ereignis) => void;
  /** Stand vor dem Schreiben merken (Spalte rechts im Chat) */
  vorSchreiben?: (pfad: string) => void;
}

/** Mehr nimmt ein Aufruf nicht an – schützt vor versehentlich riesigen Dateien */
const hoechstensZeichen = 1_000_000;
const hoechstensZellen = 200_000;
const hoechstensFolien = 200;

/** Pfad im Arbeitsordner mit der richtigen Endung; null, wenn er hinausführt */
function zielPfad(arbeitsordner: string, pfad: unknown, endung: string, standard: string): string | null {
  let roh = String(pfad ?? "").trim() || standard;
  if (!roh.toLowerCase().endsWith(endung)) roh = roh.replace(/\.[a-z0-9]{1,5}$/i, "") + endung;
  return relativImOrdner(arbeitsordner, roh);
}

/** Schreibt die Datei und stellt sie bereit */
function schreibe(kontext: OfficeKontext, relativ: string, daten: Buffer, beschreibung: unknown): string {
  const absolut = path.resolve(kontext.arbeitsordner, relativ);
  kontext.vorSchreiben?.(absolut);
  fs.mkdirSync(path.dirname(absolut), { recursive: true });
  fs.writeFileSync(absolut, daten);
  return stelleBereit(kontext.melde, kontext.arbeitsordner, relativ, String(beschreibung ?? ""));
}

/** Zeilen als Listen von Zellen; Zeilen als Objekte (häufig von Modellen) werden zu Kopfzeile + Werten */
export function leseZeilen(roh: unknown): Zelle[][] {
  if (!Array.isArray(roh)) return [];
  const zelle = (wert: unknown): Zelle =>
    wert === null || wert === undefined ? null : typeof wert === "number" || typeof wert === "boolean" ? wert : typeof wert === "object" ? JSON.stringify(wert) : String(wert);
  if (roh.length > 0 && roh.every((z) => z && typeof z === "object" && !Array.isArray(z))) {
    const spalten = [...new Set(roh.flatMap((z) => Object.keys(z as object)))];
    return [spalten, ...roh.map((z) => spalten.map((s) => zelle((z as Record<string, unknown>)[s])))];
  }
  return roh.map((z) => (Array.isArray(z) ? z.map(zelle) : [zelle(z)]));
}

function wordErstellen(kontext: OfficeKontext): PlattformTool {
  return {
    name: "word_erstellen",
    beschreibung:
      "Erstellt ein Word-Dokument (.docx) aus Markdown in deinem Arbeitsverzeichnis und stellt es dem Nutzer im Chat zum Download bereit. " +
      "Unterstützt: Überschriften (#, ##, ###), Absätze, Aufzählungen und nummerierte Listen (auch eingerückt), Tabellen (| a | b |), " +
      "Codeblöcke, Zitate (>), **fett**, *kursiv*, `Code` und [Links](url). Keine Bilder.",
    parameter: {
      type: "object",
      properties: {
        pfad: { type: "string", description: "Dateiname relativ zum Arbeitsverzeichnis, z. B. konzept.docx" },
        inhalt: { type: "string", description: "Der ganze Inhalt als Markdown" },
        titel: { type: "string", description: "Titel in den Dokumenteigenschaften (optional)" },
        beschreibung: { type: "string", description: "Ein kurzer Satz, was im Dokument steht (optional)" },
      },
      required: ["pfad", "inhalt"],
    },
    fuehreAus(argumente) {
      const inhalt = String(argumente?.inhalt ?? "");
      if (!inhalt.trim()) return "Fehler: Der Inhalt ist leer.";
      if (inhalt.length > hoechstensZeichen) return `Fehler: Höchstens ${hoechstensZeichen.toLocaleString("de-DE")} Zeichen je Dokument.`;
      const relativ = zielPfad(kontext.arbeitsordner, argumente?.pfad, ".docx", "dokument.docx");
      if (!relativ) return "Fehler: Die Datei muss im Arbeitsverzeichnis liegen.";
      return schreibe(kontext, relativ, markdownZuDocx(inhalt, String(argumente?.titel ?? "")), argumente?.beschreibung);
    },
  };
}

function excelErstellen(kontext: OfficeKontext): PlattformTool {
  return {
    name: "excel_erstellen",
    beschreibung:
      "Erstellt eine Excel-Datei (.xlsx) in deinem Arbeitsverzeichnis und stellt sie dem Nutzer im Chat zum Download bereit. " +
      "Je Blatt eine Liste von Zeilen; die erste Zeile ist die Kopfzeile (fett, fixiert, mit Filter). Zahlen als Zahl angeben, " +
      "Werte mit führenden Nullen (z. B. Materialnummern) als Text.",
    parameter: {
      type: "object",
      properties: {
        pfad: { type: "string", description: "Dateiname relativ zum Arbeitsverzeichnis, z. B. objekte.xlsx" },
        blaetter: {
          type: "array",
          description: "Die Tabellenblätter",
          items: {
            type: "object",
            properties: {
              name: { type: "string", description: "Name des Blatts (höchstens 31 Zeichen)" },
              zeilen: {
                type: "array",
                description: "Zeilen, jede eine Liste von Zellen (Text oder Zahl); die erste Zeile ist die Kopfzeile",
                items: { type: "array", items: {} },
              },
            },
            required: ["name", "zeilen"],
          },
        },
        beschreibung: { type: "string", description: "Ein kurzer Satz, was in der Datei steht (optional)" },
      },
      required: ["pfad", "blaetter"],
    },
    fuehreAus(argumente) {
      const roh: unknown[] = Array.isArray(argumente?.blaetter) ? argumente.blaetter : [];
      const blaetter: Blatt[] = roh.map((b: any, i) => ({ name: String(b?.name ?? `Blatt${i + 1}`), zeilen: leseZeilen(b?.zeilen) }));
      if (blaetter.every((b) => b.zeilen.length === 0)) return "Fehler: Keine Zeilen angegeben.";
      const zellen = blaetter.reduce((summe, b) => summe + b.zeilen.reduce((s, z) => s + z.length, 0), 0);
      if (zellen > hoechstensZellen) return `Fehler: Höchstens ${hoechstensZellen.toLocaleString("de-DE")} Zellen je Datei.`;
      const relativ = zielPfad(kontext.arbeitsordner, argumente?.pfad, ".xlsx", "tabelle.xlsx");
      if (!relativ) return "Fehler: Die Datei muss im Arbeitsverzeichnis liegen.";
      return schreibe(kontext, relativ, tabellenZuXlsx(blaetter), argumente?.beschreibung);
    },
  };
}

function powerpointErstellen(kontext: OfficeKontext): PlattformTool {
  return {
    name: "powerpoint_erstellen",
    beschreibung:
      "Erstellt eine PowerPoint-Präsentation (.pptx, 16:9) in deinem Arbeitsverzeichnis und stellt sie dem Nutzer im Chat zum Download bereit. " +
      "Mit titel beginnt sie mit einer Titelfolie. Jede Folie hat einen Titel und Inhalt als Markdown: Aufzählungen und nummerierte Listen " +
      "(auch eingerückt), Absätze, ### Zwischenüberschriften, Tabellen (| a | b |), Codeblöcke, Zitate (>), **fett**, *kursiv*, `Code`. " +
      "Eine Folie ohne Inhalt wird eine Abschnittsfolie. Die Schrift wird kleiner, je mehr auf einer Folie steht – halte Folien knapp " +
      "(etwa bis 7 Punkte) und verteile mehr auf mehrere Folien. Keine Bilder, keine Sprechernotizen.",
    parameter: {
      type: "object",
      properties: {
        pfad: { type: "string", description: "Dateiname relativ zum Arbeitsverzeichnis, z. B. vorstellung.pptx" },
        titel: { type: "string", description: "Titel der Titelfolie (optional; ohne Titel keine Titelfolie)" },
        untertitel: { type: "string", description: "Untertitel der Titelfolie, z. B. Datum oder Anlass (optional)" },
        folien: {
          type: "array",
          description: "Die Folien nach der Titelfolie",
          items: {
            type: "object",
            properties: {
              titel: { type: "string", description: "Überschrift der Folie" },
              inhalt: { type: "string", description: "Inhalt als Markdown (leer = Abschnittsfolie)" },
            },
            required: ["titel"],
          },
        },
        beschreibung: { type: "string", description: "Ein kurzer Satz, was in der Präsentation steht (optional)" },
      },
      required: ["pfad", "folien"],
    },
    fuehreAus(argumente) {
      const roh: unknown[] = Array.isArray(argumente?.folien) ? argumente.folien : [];
      const folien: Folie[] = roh.map((f: any) => (typeof f === "string" ? { titel: f } : { titel: String(f?.titel ?? ""), inhalt: String(f?.inhalt ?? "") }));
      const titel = String(argumente?.titel ?? "");
      if (folien.length === 0 && !titel.trim()) return "Fehler: Keine Folien angegeben.";
      if (folien.length > hoechstensFolien) return `Fehler: Höchstens ${hoechstensFolien} Folien je Präsentation.`;
      const zeichen = folien.reduce((s, f) => s + f.titel.length + (f.inhalt?.length ?? 0), 0);
      if (zeichen > hoechstensZeichen) return `Fehler: Höchstens ${hoechstensZeichen.toLocaleString("de-DE")} Zeichen je Präsentation.`;
      const relativ = zielPfad(kontext.arbeitsordner, argumente?.pfad, ".pptx", "praesentation.pptx");
      if (!relativ) return "Fehler: Die Datei muss im Arbeitsverzeichnis liegen.";
      return schreibe(kontext, relativ, folienZuPptx(folien, titel, String(argumente?.untertitel ?? "")), argumente?.beschreibung);
    },
  };
}

export function erstelleOfficeWerkzeuge(kontext: OfficeKontext): PlattformTool[] {
  return [wordErstellen(kontext), excelErstellen(kontext), powerpointErstellen(kontext)];
}
