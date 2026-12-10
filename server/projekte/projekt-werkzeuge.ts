// Die Projekt-Werkzeuge: Damit liest und pflegt ein Agent im Projekt das Gedächtnis. Er schreibt ohne
// Freigabe und ohne Undo (Wunsch David, 2026-12-10) – jeder Aufruf steht aber wie jedes Tool im Chat.
// Welche ein Agent bekommt, steht auf der Agenten-Seite („Projekt-Werkzeuge“).
//
// Warum eigene Werkzeuge statt der Datei-Werkzeuge von Copilot: Die dürfen nur in den Arbeitsordner des
// Chats. Hier ist klar begrenzt, was geht – lesen überall im Projekt, schreiben nur Markdown im Gedächtnis.
import { hauptDatei, type ProjektWerkzeug, type WerkzeugBeschreibung } from "../../gemeinsam/projekt.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";
import * as ordner from "./projekt-ordner.ts";

/** So viel bekommt der Agent je Aufruf höchstens – mehr über ab_zeile */
const maxZeilen = 400;
const maxZeichen = 40_000;

export interface WerkzeugKontext {
  projektOrdner: string;
  /** Der Agent hat PROJEKT.md geschrieben – seine Sitzung kennt den neuen Stand */
  hauptDateiGeschrieben: (inhalt: string) => void;
}

const beschreibungen: Record<ProjektWerkzeug, Omit<WerkzeugBeschreibung, "name">> = {
  projekt_lesen: {
    beschreibung:
      "Liest eine Datei aus dem Projekt: Gedächtnis (PROJEKT.md, entscheidungen.md, offene-fragen.md, sap-objekte.md, notizen/…) oder Quellen (quellen/…, bei Word/Excel der ausgelesene Text). " +
      `Ohne datei: Liste aller Dateien. Lange Dateien kommen in Stücken zu ${maxZeilen} Zeilen – weiter mit ab_zeile.`,
    parameter: {
      type: "object",
      properties: {
        datei: { type: "string", description: "Pfad im Projekt, z. B. entscheidungen.md oder quellen/spezifikation.docx. Leer = Liste" },
        ab_zeile: { type: "number", description: "Erste Zeile (ab 1), Standard 1" },
      },
    },
  },
  projekt_suchen: {
    beschreibung: "Sucht einen Text in allen Dateien des Projekts (Gedächtnis und Quellen, ohne Groß/Klein). Liefert Datei, Zeile und Zeile als Text – günstiger, als ganze Dateien zu lesen.",
    parameter: {
      type: "object",
      properties: { suchtext: { type: "string", description: "Wort oder Satzteil" } },
      required: ["suchtext"],
    },
  },
  projekt_schreiben: {
    beschreibung:
      "Legt eine Markdown-Datei im Projektgedächtnis an oder ersetzt sie ganz: PROJEKT.md, entscheidungen.md, offene-fragen.md, sap-objekte.md oder notizen/<thema>.md. " +
      "Quellen sind schreibgeschützt. Für kleine Änderungen projekt_ersetzen nehmen.",
    parameter: {
      type: "object",
      properties: {
        datei: { type: "string", description: "z. B. notizen/tabellen.md" },
        inhalt: { type: "string", description: "Der vollständige neue Inhalt (Markdown)" },
      },
      required: ["datei", "inhalt"],
    },
  },
  projekt_ersetzen: {
    beschreibung:
      "Ändert eine Stelle in einer Gedächtnis-Datei: alt wird durch neu ersetzt; alt muss genau einmal vorkommen. Zum Anhängen einer Zeile die letzte vorhandene Zeile als alt nehmen und in neu wiederholen.",
    parameter: {
      type: "object",
      properties: {
        datei: { type: "string", description: "z. B. entscheidungen.md" },
        alt: { type: "string", description: "Die Stelle, wie sie jetzt in der Datei steht" },
        neu: { type: "string", description: "Was dort stattdessen stehen soll" },
      },
      required: ["datei", "alt", "neu"],
    },
  },
};

/** Für Agenten-Seite und Projektseite: so bekommt das Modell die Werkzeuge */
export function werkzeugBeschreibungen(): WerkzeugBeschreibung[] {
  return (Object.keys(beschreibungen) as ProjektWerkzeug[]).map((name) => ({ name, ...beschreibungen[name] }));
}

function groesse(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${Math.round(bytes / 1024)} KB`;
}

/** Fehler sind für den Agenten ein normales Ergebnis – er soll darauf reagieren können */
function sicher(arbeit: () => string | Promise<string>): Promise<string> {
  return Promise.resolve()
    .then(arbeit)
    .catch((fehler) => `Fehler: ${(fehler as Error).message}`);
}

function liste(kontext: WerkzeugKontext): string {
  const dateien = ordner.listeDateien(kontext.projektOrdner);
  const zeilen = dateien.map((d) => `- ${d.pfad} (${groesse(d.groesse)}${d.art === "quelle" ? ", Quelle" : ""}${d.textPfad ? ", Text ausgelesen" : ""})`);
  return [`Dateien im Projekt:`, ...(zeilen.length ? zeilen : ["(keine)"])].join("\n");
}

function lesen(kontext: WerkzeugKontext, argumente: any): string {
  const datei = String(argumente?.datei ?? "").trim();
  if (!datei) return liste(kontext);
  const text = ordner.leseText(kontext.projektOrdner, datei);
  if (text === null) return `${datei} ist keine Textdatei (z. B. ein Bild) und lässt sich nicht als Text lesen.`;
  const zeilen = text.split("\n");
  const ab = Math.max(1, Math.round(Number(argumente?.ab_zeile) || 1));
  let stueck = zeilen.slice(ab - 1, ab - 1 + maxZeilen).join("\n");
  if (stueck.length > maxZeichen) stueck = stueck.slice(0, maxZeichen);
  const bis = ab - 1 + stueck.split("\n").length;
  const kopf = `${datei} – Zeilen ${ab} bis ${Math.min(bis, zeilen.length)} von ${zeilen.length}`;
  const weiter = bis < zeilen.length ? `\n\n(Weiter mit ab_zeile ${bis + 1}.)` : "";
  return `${kopf}\n\n${stueck}${weiter}`;
}

function suchen(kontext: WerkzeugKontext, argumente: any): string {
  const suchtext = String(argumente?.suchtext ?? "");
  const funde = ordner.suche(kontext.projektOrdner, suchtext);
  if (funde.length === 0) return `„${suchtext}“ kommt im Projekt nicht vor.`;
  return funde.map((f) => `${f.pfad}:${f.zeile}: ${f.text}`).join("\n");
}

function schreiben(kontext: WerkzeugKontext, argumente: any): string {
  const inhalt = String(argumente?.inhalt ?? "");
  const pfad = ordner.schreibeGedaechtnis(kontext.projektOrdner, String(argumente?.datei ?? ""), inhalt);
  if (pfad === hauptDatei) kontext.hauptDateiGeschrieben(inhalt);
  return `${pfad} gespeichert (${inhalt.split("\n").length} Zeilen).`;
}

function ersetzen(kontext: WerkzeugKontext, argumente: any): string {
  const datei = String(argumente?.datei ?? "");
  const neu = ordner.ersetzeImGedaechtnis(kontext.projektOrdner, datei, String(argumente?.alt ?? ""), String(argumente?.neu ?? ""));
  if (datei.replace(/^\/+/, "") === hauptDatei) kontext.hauptDateiGeschrieben(neu);
  return `${datei} geändert.`;
}

const ausfuehrungen: Record<ProjektWerkzeug, (kontext: WerkzeugKontext, argumente: any) => string | Promise<string>> = {
  projekt_lesen: lesen,
  projekt_suchen: suchen,
  projekt_schreiben: schreiben,
  projekt_ersetzen: ersetzen,
};

/** Die Werkzeuge mit diesen Namen (die der Agent haben darf) */
export function erstelleProjektWerkzeuge(kontext: WerkzeugKontext, namen: string[]): PlattformTool[] {
  return werkzeugBeschreibungen()
    .filter((w) => namen.includes(w.name))
    .map((w) => ({
      name: w.name,
      beschreibung: w.beschreibung,
      parameter: w.parameter,
      fuehreAus: (argumente: any) => sicher(() => ausfuehrungen[w.name as ProjektWerkzeug](kontext, argumente)),
    }));
}
