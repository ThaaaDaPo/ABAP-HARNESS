// Erkennt, was für eine Datei es ist, und liest ihren Text aus – damit ein Agent mit fast jeder Datei
// etwas anfangen kann:
// - Text (auch Quelltext, CSV, JSON, XML, ABAP-Exporte in Windows-1252): wie sie ist
// - PDF: wird nicht ausgelesen (E-103) – die Oberfläche nimmt PDFs gar nicht erst an; kommt doch eine,
//   bekommt der Agent einen Hinweis statt Text.
// - Word, Excel, PowerPoint und OpenDocument: Text aus dem XML im Archiv (office.ts)
// - Bilder: PNG, JPEG, GIF und WebP gehen als Bild an das Modell; andere Bildformate nicht
// - alles andere: wird abgelegt, der Agent erfährt Name, Art und Größe
// Erkannt wird am Inhalt (Signatur), die Endung hilft nur, wo der Inhalt nichts verrät.
import type { DateiArt } from "../../gemeinsam/typen.ts";
import { officeText } from "./office.ts";
import { istZip } from "./zip.ts";

export interface Ausgelesen {
  art: DateiArt;
  /** Der Text der Datei; null, wenn sich keiner lesen lässt */
  text: string | null;
  bildFuersModell: boolean;
  hinweis: string | null;
}

const beginntMit = (daten: Buffer, ...bytes: number[]) => bytes.every((b, i) => daten[i] === b);

function bildArt(daten: Buffer): boolean {
  return (
    beginntMit(daten, 0x89, 0x50, 0x4e, 0x47) || // PNG
    beginntMit(daten, 0xff, 0xd8, 0xff) || // JPEG
    daten.subarray(0, 4).toString("latin1") === "GIF8" ||
    (daten.subarray(0, 4).toString("latin1") === "RIFF" && daten.subarray(8, 12).toString("latin1") === "WEBP")
  );
}

/** Altes Office-Format (doc, xls, ppt) und Outlook-Nachrichten (msg): „Compound File“ */
const istCompoundFile = (daten: Buffer) => beginntMit(daten, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);

export const pdfHinweis = "PDF wird nicht ausgelesen – bitte den Text als .txt, .md oder .docx anhängen.";

const andereBilder = new Set(["bmp", "tif", "tiff", "heic", "heif", "ico", "psd"]);

/**
 * Text, wenn die Datei wie Text aussieht: UTF-8 (mit oder ohne BOM), UTF-16 mit BOM, sonst
 * Windows-1252 (so speichern SAP GUI und ältere Windows-Programme). Binärdaten erkennt man an Null-Bytes.
 */
function alsText(daten: Buffer): string | null {
  if (beginntMit(daten, 0xff, 0xfe)) return new TextDecoder("utf-16le").decode(daten.subarray(2));
  if (beginntMit(daten, 0xfe, 0xff)) return new TextDecoder("utf-16be").decode(daten.subarray(2));
  const probe = daten.subarray(0, 8192);
  if (probe.includes(0)) return null;
  // Viele Steuerzeichen (außer Tab, Zeilenumbruch) = kein Text
  let steuer = 0;
  for (const b of probe) if (b < 9 || (b > 13 && b < 32)) steuer++;
  if (probe.length > 0 && steuer / probe.length > 0.02) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(daten).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(daten);
  }
}

export async function leseInhalt(name: string, daten: Buffer): Promise<Ausgelesen> {
  const endung = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";

  if (bildArt(daten)) return { art: "bild", text: null, bildFuersModell: true, hinweis: null };
  if (andereBilder.has(endung)) {
    return { art: "bild", text: null, bildFuersModell: false, hinweis: "Dieses Bildformat geht nicht an das Modell (nur PNG, JPEG, GIF, WebP)." };
  }

  if (daten.subarray(0, 5).toString("latin1") === "%PDF-") return { art: "sonstige", text: null, bildFuersModell: false, hinweis: pdfHinweis };

  if (istZip(daten)) {
    try {
      const office = officeText(daten);
      if (office) return { art: office.art, text: office.text, bildFuersModell: false, hinweis: null };
      return { art: "sonstige", text: null, bildFuersModell: false, hinweis: "ZIP-Archiv – der Inhalt wird nicht ausgelesen." };
    } catch (fehler) {
      return { art: "sonstige", text: null, bildFuersModell: false, hinweis: `Archiv ließ sich nicht lesen: ${(fehler as Error).message}` };
    }
  }

  if (istCompoundFile(daten)) {
    const outlook = endung === "msg";
    return {
      art: "sonstige",
      text: null,
      bildFuersModell: false,
      hinweis: outlook
        ? "Outlook-Nachricht (.msg) wird nicht ausgelesen – bitte als .eml oder Text speichern."
        : "Altes Office-Format (.doc/.xls/.ppt) wird nicht ausgelesen – bitte als .docx/.xlsx/.pptx speichern.",
    };
  }

  const text = alsText(daten);
  if (text !== null) return { art: "text", text, bildFuersModell: false, hinweis: null };
  return { art: "sonstige", text: null, bildFuersModell: false, hinweis: "Binärdatei – der Inhalt wird nicht ausgelesen." };
}
