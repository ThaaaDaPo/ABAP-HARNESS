// Baustein „Output“: macht aus einem Ergebnis einen Abschnitt des Endergebnisses – als Markdown-Text,
// Tabelle oder Datei (md, csv, json). Deterministisch, ohne KI. Kein HTML und kein Code: Die Oberfläche
// stellt Markdown über den vorhandenen, bereinigten Markdown-Baustein dar und Tabellen selbst.
import type { ErgebnisAbschnitt, KnotenVon } from "../../../gemeinsam/workflow/typen.ts";
import { KnotenFehler } from "./gemeinsam.ts";

const istObjekt = (wert: unknown): wert is Record<string, unknown> => typeof wert === "object" && wert !== null && !Array.isArray(wert);

/** Ein Wert in einer Tabellenzelle bzw. einer Zeile */
export function zellText(wert: unknown): string {
  if (wert === null || wert === undefined) return "";
  if (typeof wert === "string") return wert;
  if (typeof wert === "number" || typeof wert === "boolean") return String(wert);
  if (Array.isArray(wert) && wert.every((w) => typeof w !== "object" || w === null)) return wert.map(zellText).join(", ");
  return JSON.stringify(wert);
}

/** Zeilen einer Tabelle: Listen von Objekten direkt, sonst je Element eine Zeile { wert }. */
export function alsZeilen(wert: unknown): Record<string, unknown>[] {
  const liste = Array.isArray(wert) ? wert : [wert];
  return liste.map((zeile) => (istObjekt(zeile) ? zeile : { wert: zeile }));
}

/** Alle Spalten in der Reihenfolge, in der sie zuerst vorkommen */
export function alleSpalten(zeilen: Record<string, unknown>[]): string[] {
  const spalten: string[] = [];
  for (const zeile of zeilen) for (const name of Object.keys(zeile)) if (!spalten.includes(name)) spalten.push(name);
  return spalten;
}

const mdZelle = (wert: unknown) => zellText(wert).replaceAll("|", "\\|").replace(/\r?\n/g, "<br>");

export function markdownTabelle(spalten: string[], zeilen: Record<string, unknown>[]): string {
  if (spalten.length === 0) return "_(keine Einträge)_";
  return [`| ${spalten.map(mdZelle).join(" | ")} |`, `| ${spalten.map(() => "---").join(" | ")} |`, ...zeilen.map((z) => `| ${spalten.map((s) => mdZelle(z[s])).join(" | ")} |`)].join("\n");
}

/** Ein beliebiges Ergebnis lesbar als Markdown: Text bleibt Text, Listen von Objekten werden Tabellen, Objekte Feldlisten. */
export function alsMarkdown(wert: unknown): string {
  if (typeof wert === "string") return wert;
  if (Array.isArray(wert)) {
    if (wert.length === 0) return "_(keine Einträge)_";
    if (wert.every(istObjekt)) {
      const zeilen = wert as Record<string, unknown>[];
      return markdownTabelle(alleSpalten(zeilen), zeilen);
    }
    return wert.map((w) => `- ${zellText(w)}`).join("\n");
  }
  if (istObjekt(wert)) {
    return Object.entries(wert)
      .map(([name, inhalt]) => {
        if (typeof inhalt === "string" && inhalt.includes("\n")) return `**${name}:**\n\n${inhalt}`;
        if (Array.isArray(inhalt) && inhalt.length > 0 && inhalt.every(istObjekt)) return `**${name}:**\n\n${alsMarkdown(inhalt)}`;
        if (Array.isArray(inhalt)) return `**${name}:**${inhalt.length === 0 ? " –" : `\n\n${alsMarkdown(inhalt)}`}`;
        return `**${name}:** ${zellText(inhalt)}`;
      })
      .join("\n\n");
  }
  return zellText(wert);
}

function csvFeld(wert: unknown): string {
  const text = zellText(wert);
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** CSV mit Semikolon (so öffnet ein deutsches Excel sie direkt) */
export function alsCsv(spalten: string[], zeilen: Record<string, unknown>[]): string {
  return [spalten.map(csvFeld).join(";"), ...zeilen.map((z) => spalten.map((s) => csvFeld(z[s])).join(";"))].join("\r\n") + "\r\n";
}

/** Den Abschnitt bauen. `ergebnisse`: Ergebnisse der bisherigen Bausteine, `namen` für Meldungen. */
export function baueAbschnitt(knoten: KnotenVon<"output">, ergebnisse: Map<string, unknown>, quellName: string): ErgebnisAbschnitt {
  const c = knoten.konfiguration;
  if (!ergebnisse.has(c.quelle)) throw new KnotenFehler("eingabe", `„${quellName}“ hat (noch) kein Ergebnis.`);
  let wert = ergebnisse.get(c.quelle);
  if (c.feld) {
    if (!istObjekt(wert) || !(c.feld in wert)) throw new KnotenFehler("eingabe", `Im Ergebnis von „${quellName}“ gibt es das Feld „${c.feld}“ nicht.`);
    wert = wert[c.feld];
  }
  const titel = knoten.name;
  const zeilen = () => alsZeilen(wert);
  const spaltenVon = (z: Record<string, unknown>[]) => (c.spalten.length > 0 ? c.spalten : alleSpalten(z));
  switch (c.darstellung) {
    case "markdown":
      return { titel, darstellung: "markdown", text: alsMarkdown(wert) };
    case "tabelle": {
      const z = zeilen();
      return { titel, darstellung: "tabelle", spalten: spaltenVon(z), zeilen: z };
    }
    case "datei": {
      const dateiname = `${c.dateiname}.${c.dateiformat}`;
      if (c.dateiformat === "json") return { titel, darstellung: "datei", dateiname, mime: "application/json", inhalt: JSON.stringify(wert, null, 2) + "\n" };
      if (c.dateiformat === "csv") {
        const z = zeilen();
        return { titel, darstellung: "datei", dateiname, mime: "text/csv", inhalt: alsCsv(spaltenVon(z), z) };
      }
      return { titel, darstellung: "datei", dateiname, mime: "text/markdown", inhalt: alsMarkdown(wert) + "\n" };
    }
  }
}

/** Das Endergebnis als Text – für Agenten, die den Workflow gestartet haben. Dateien gekürzt. */
export function ergebnisAlsText(abschnitte: ErgebnisAbschnitt[]): string {
  return abschnitte
    .map((a) => {
      if (a.darstellung === "markdown") return `## ${a.titel}\n${a.text}`;
      if (a.darstellung === "tabelle") return `## ${a.titel}\n${markdownTabelle(a.spalten, a.zeilen)}`;
      const inhalt = a.inhalt.length > 8000 ? `${a.inhalt.slice(0, 8000)}\n… (gekürzt, ${a.inhalt.length} Zeichen)` : a.inhalt;
      return `## ${a.titel}\nDatei ${a.dateiname}:\n${inhalt}`;
    })
    .join("\n\n");
}
