// Text aus Office-Dokumenten: Word (docx), Excel (xlsx), PowerPoint (pptx) und die OpenDocument-
// Gegenstücke (odt, ods, odp). Alle sind ZIP-Archive mit XML; gelesen wird nur der Text – Formatierung,
// Bilder und Formeln fallen weg. Tabellen werden zu Zeilen mit Tabulatoren, je Blatt eine Überschrift.
import { leseZip, type ZipEintrag } from "./zip.ts";

/** &amp; usw. und Zeichen-Nummern zurück in Zeichen */
function entities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    const k = e.toLowerCase();
    if (k === "amp") return "&";
    if (k === "lt") return "<";
    if (k === "gt") return ">";
    if (k === "quot") return '"';
    if (k === "apos") return "'";
    return String.fromCodePoint(k.startsWith("#x") ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
  });
}

/** Fasst Leerzeilen zusammen und schneidet Leerraum an den Zeilenenden ab */
function aufraeumen(text: string): string {
  return text
    .split("\n")
    .map((z) => z.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Nummer im Dateinamen (slide12.xml → 12), damit Folien und Blätter in der richtigen Reihenfolge kommen */
const nummer = (name: string) => Number(name.match(/(\d+)\.xml$/)?.[1] ?? 0);

function datei(eintraege: ZipEintrag[], name: string): string | null {
  const eintrag = eintraege.find((e) => e.name === name);
  return eintrag ? eintrag.lies().toString("utf8") : null;
}

function word(eintraege: ZipEintrag[]): string {
  const xml = datei(eintraege, "word/document.xml") ?? "";
  let text = "";
  for (const t of xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>|<\/w:p>/g)) {
    if (t[1] !== undefined) text += entities(t[1]);
    else text += t[0] === "<w:tab/>" ? "\t" : "\n";
  }
  return aufraeumen(text);
}

function powerpoint(eintraege: ZipEintrag[]): string {
  const folien = eintraege.filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name)).sort((a, b) => nummer(a.name) - nummer(b.name));
  return aufraeumen(
    folien
      .map((folie, i) => {
        let text = "";
        for (const t of folie.lies().toString("utf8").matchAll(/<a:t>([^<]*)<\/a:t>|<\/a:p>/g)) text += t[1] !== undefined ? entities(t[1]) : "\n";
        return `## Folie ${i + 1}\n${text.trim()}`;
      })
      .join("\n\n"),
  );
}

/** Excel: Zellen je Zeile mit Tabulator getrennt; Texte stehen in sharedStrings, Zahlen direkt in der Zelle */
function excel(eintraege: ZipEintrag[]): string {
  const geteilt = [...(datei(eintraege, "xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((si) =>
    [...si[1].matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((t) => entities(t[1])).join(""),
  );
  const namen = [...(datei(eintraege, "xl/workbook.xml") ?? "").matchAll(/<sheet\s[^>]*name="([^"]*)"/g)].map((s) => entities(s[1]));
  const blaetter = eintraege.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name)).sort((a, b) => nummer(a.name) - nummer(b.name));
  return aufraeumen(
    blaetter
      .map((blatt, i) => {
        const zeilen = [...blatt.lies().toString("utf8").matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((zeile) =>
          [...zeile[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)]
            .map((zelle) => {
              const art = zelle[1].match(/\bt="(\w+)"/)?.[1];
              const inhalt = zelle[2] ?? "";
              if (art === "inlineStr") return [...inhalt.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((t) => entities(t[1])).join("");
              const wert = inhalt.match(/<v>([^<]*)<\/v>/)?.[1] ?? "";
              return art === "s" ? (geteilt[Number(wert)] ?? "") : entities(wert);
            })
            .join("\t"),
        );
        return `## Blatt ${namen[i] ?? i + 1}\n${zeilen.join("\n")}`;
      })
      .join("\n\n"),
  );
}

/** OpenDocument: Absätze und Überschriften als Zeilen, Tabellenzellen mit Tabulator */
function openDocument(eintraege: ZipEintrag[]): string {
  const xml = datei(eintraege, "content.xml") ?? "";
  const text = xml
    .replace(/<text:tab\/>/g, "\t")
    .replace(/<text:s(?:\s+text:c="(\d+)")?\/>/g, (_, n?: string) => " ".repeat(Number(n ?? 1)))
    .replace(/<text:line-break\/>/g, "\n")
    .replace(/<\/table:table-cell>/g, "\t")
    .replace(/<\/(text:p|text:h|table:table-row)>/g, "\n")
    .replace(/<[^>]+>/g, "");
  return aufraeumen(entities(text));
}

export type OfficeArt = "dokument" | "tabelle" | "praesentation";

/** Liest den Text; null, wenn es kein bekanntes Office-Format ist. */
export function officeText(daten: Buffer): { art: OfficeArt; text: string } | null {
  const eintraege = leseZip(daten);
  const hat = (name: string) => eintraege.some((e) => e.name === name);
  if (hat("word/document.xml")) return { art: "dokument", text: word(eintraege) };
  if (hat("xl/workbook.xml")) return { art: "tabelle", text: excel(eintraege) };
  if (hat("ppt/presentation.xml")) return { art: "praesentation", text: powerpoint(eintraege) };
  if (hat("content.xml")) {
    const typ = datei(eintraege, "mimetype") ?? "";
    const art: OfficeArt = typ.includes("spreadsheet") ? "tabelle" : typ.includes("presentation") ? "praesentation" : "dokument";
    return { art, text: openDocument(eintraege) };
  }
  return null;
}
