// Schreibt ein Word-Dokument (docx) aus Markdown – für das Werkzeug word_erstellen (E-161). Ohne Zusatzpaket:
// Eine docx-Datei ist ein ZIP-Archiv mit ein paar XML-Dateien, gepackt mit schreibeZip.
// Kann, was Agenten in Berichten brauchen: Überschriften (#–####), Absätze, Aufzählungen und nummerierte
// Listen (auch eingerückt), Tabellen, Codeblöcke, Zitate, Trennlinien und im Text **fett**, *kursiv*,
// `Code` und [Links](url). Bilder und verschachtelte Tabellen nicht.
import { schreibeZip } from "./zip.ts";

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface Lauf {
  text: string;
  fett?: boolean;
  kursiv?: boolean;
  code?: boolean;
}

/** Text einer Zeile in Läufe zerlegen: **fett**, *kursiv* bzw. _kursiv_, `Code`, [Text](Adresse) */
export function zerlegeText(zeile: string): Lauf[] {
  const laeufe: Lauf[] = [];
  // Unterstriche betonen nur an Wortgrenzen (wie in CommonMark) – sonst würde ZCL_KUNDEN_SERVICE zu „ZCLKUNDENSERVICE“
  const muster =
    /\*\*(.+?)\*\*|(?<![\p{L}\p{N}_])__(.+?)__(?![\p{L}\p{N}_])|\*(?!\s)(.+?)(?<!\s)\*|(?<![\p{L}\p{N}_])_(?!\s)(.+?)(?<!\s)_(?![\p{L}\p{N}_])|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/gu;
  let stelle = 0;
  for (const treffer of zeile.matchAll(muster)) {
    if (treffer.index > stelle) laeufe.push({ text: zeile.slice(stelle, treffer.index) });
    const fett = treffer[1] ?? treffer[2];
    const kursiv = treffer[3] ?? treffer[4];
    if (fett !== undefined) laeufe.push(...zerlegeText(fett).map((l) => ({ ...l, fett: true })));
    else if (kursiv !== undefined) laeufe.push(...zerlegeText(kursiv).map((l) => ({ ...l, kursiv: true })));
    else if (treffer[5] !== undefined) laeufe.push({ text: treffer[5], code: true });
    else laeufe.push({ text: treffer[6] }, { text: ` (${treffer[7]})` });
    stelle = treffer.index + treffer[0].length;
  }
  if (stelle < zeile.length) laeufe.push({ text: zeile.slice(stelle) });
  return laeufe;
}

function laufXml(lauf: Lauf, extra = ""): string {
  const eigenschaften = [lauf.fett && "<w:b/>", lauf.kursiv && "<w:i/>", lauf.code && '<w:rStyle w:val="CodeZeichen"/>', extra].filter(Boolean).join("");
  return `<w:r>${eigenschaften ? `<w:rPr>${eigenschaften}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(lauf.text)}</w:t></w:r>`;
}

function absatz(laeufe: Lauf[], stil?: string, zusatz = "", laufExtra = ""): string {
  const pPr = stil || zusatz ? `<w:pPr>${stil ? `<w:pStyle w:val="${stil}"/>` : ""}${zusatz}</w:pPr>` : "";
  return `<w:p>${pPr}${laeufe.map((l) => laufXml(l, laufExtra)).join("")}</w:p>`;
}

/** Zellen einer Tabellenzeile „| a | b |“ (auch für PowerPoint) */
export function zellen(zeile: string): string[] {
  return zeile.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((z) => z.trim());
}

export const istTrennzeile = (zeile: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(zeile);

function tabelle(zeilen: string[][]): string {
  const spalten = Math.max(...zeilen.map((z) => z.length));
  const rand = ["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`).join("");
  const kopf = `<w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${rand}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>`;
  const raster = `<w:tblGrid>${'<w:gridCol w:w="2000"/>'.repeat(spalten)}</w:tblGrid>`;
  const reihen = zeilen.map((zeile, i) => {
    const titel = i === 0;
    const zellenXml = Array.from({ length: spalten }, (_, s) => {
      const schattierung = titel ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : "";
      return `<w:tc><w:tcPr>${schattierung}</w:tcPr>${absatz(zerlegeText(zeile[s] ?? ""), "Tabelle", "", titel ? "<w:b/>" : "")}</w:tc>`;
    }).join("");
    return `<w:tr>${titel ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${zellenXml}</w:tr>`;
  });
  // Nach einer Tabelle braucht Word einen Absatz, sonst kleben zwei Tabellen zusammen
  return `<w:tbl>${kopf}${raster}${reihen.join("")}</w:tbl><w:p/>`;
}

/** Macht aus Markdown den Inhalt von word/document.xml und zählt die nummerierten Listen (je Liste eigene Zählung) */
function koerper(markdown: string): { xml: string; nummerierteListen: number } {
  const zeilen = markdown.replace(/\r\n?/g, "\n").split("\n");
  const teile: string[] = [];
  let nummerierteListen = 0;
  /** Nummer der laufenden nummerierten Liste; endet an einer Zeile, die nicht dazugehört */
  let aktuelleListe = 0;
  let absatzZeilen: string[] = [];

  const schliesseAbsatz = () => {
    if (absatzZeilen.length > 0) teile.push(absatz(zerlegeText(absatzZeilen.join(" "))));
    absatzZeilen = [];
  };

  for (let i = 0; i < zeilen.length; i++) {
    const zeile = zeilen[i];
    const liste = zeile.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (!liste) aktuelleListe = 0;

    if (!zeile.trim()) {
      schliesseAbsatz();
      continue;
    }
    const codeStart = zeile.match(/^\s*(```|~~~)/);
    if (codeStart) {
      schliesseAbsatz();
      const code: string[] = [];
      while (++i < zeilen.length && !zeilen[i].trim().startsWith(codeStart[1])) code.push(zeilen[i]);
      for (const c of code.length > 0 ? code : [""]) teile.push(absatz([{ text: c }], "Code"));
      continue;
    }
    const ueberschrift = zeile.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    if (ueberschrift) {
      schliesseAbsatz();
      teile.push(absatz(zerlegeText(ueberschrift[2]), `Heading${Math.min(ueberschrift[1].length, 4)}`));
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(zeile)) {
      schliesseAbsatz();
      teile.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BFBFBF"/></w:pBdr></w:pPr></w:p>');
      continue;
    }
    if (zeile.trim().startsWith("|") && i + 1 < zeilen.length && istTrennzeile(zeilen[i + 1])) {
      schliesseAbsatz();
      const reihen = [zellen(zeile)];
      i++;
      while (i + 1 < zeilen.length && zeilen[i + 1].trim().startsWith("|")) reihen.push(zellen(zeilen[++i]));
      teile.push(tabelle(reihen));
      continue;
    }
    if (liste) {
      schliesseAbsatz();
      const ebene = Math.min(Math.floor(liste[1].replace(/\t/g, "  ").length / 2), 3);
      const nummeriert = /\d/.test(liste[2]);
      if (nummeriert && aktuelleListe === 0) aktuelleListe = ++nummerierteListen;
      // numId 1 = Aufzählung; ab 2 je nummerierte Liste eine eigene Zählung
      const numId = nummeriert ? aktuelleListe + 1 : 1;
      teile.push(absatz(zerlegeText(liste[3]), "Liste", `<w:numPr><w:ilvl w:val="${ebene}"/><w:numId w:val="${numId}"/></w:numPr>`));
      continue;
    }
    if (zeile.startsWith(">")) {
      schliesseAbsatz();
      teile.push(absatz(zerlegeText(zeile.replace(/^>\s?/, "")), "Zitat"));
      continue;
    }
    absatzZeilen.push(zeile.trim());
  }
  schliesseAbsatz();
  return { xml: teile.join(""), nummerierteListen };
}

const schriftart = '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>';
const codeSchrift = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>';

function stilUeberschrift(nr: number, groesse: number, abstand: number): string {
  return `<w:style w:type="paragraph" w:styleId="Heading${nr}"><w:name w:val="heading ${nr}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
<w:pPr><w:keepNext/><w:spacing w:before="${abstand}" w:after="80"/><w:outlineLvl w:val="${nr - 1}"/></w:pPr><w:rPr><w:b/><w:color w:val="1F3864"/><w:sz w:val="${groesse}"/></w:rPr></w:style>`;
}

const stile = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr>${schriftart}<w:sz w:val="22"/><w:lang w:val="de-DE"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
${stilUeberschrift(1, 32, 360)}${stilUeberschrift(2, 28, 280)}${stilUeberschrift(3, 24, 240)}${stilUeberschrift(4, 22, 200)}
<w:style w:type="paragraph" w:styleId="Liste"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Tabelle"><w:name w:val="Tabelle"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr>${codeSchrift}<w:sz w:val="19"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Zitat"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="BFBFBF"/></w:pBdr></w:pPr><w:rPr><w:i/><w:color w:val="595959"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="CodeZeichen"><w:name w:val="Code Zeichen"/><w:rPr>${codeSchrift}<w:sz w:val="20"/><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/></w:rPr></w:style>
</w:styles>`;

function ebenen(nummeriert: boolean): string {
  const zeichen = ["•", "◦", "▪", "•"];
  return [0, 1, 2, 3]
    .map((e) => {
      const format = nummeriert ? `<w:numFmt w:val="${e % 2 === 0 ? "decimal" : "lowerLetter"}"/><w:lvlText w:val="%${e + 1}."/>` : `<w:numFmt w:val="bullet"/><w:lvlText w:val="${zeichen[e]}"/>`;
      return `<w:lvl w:ilvl="${e}"><w:start w:val="1"/>${format}<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${360 * (e + 1) + 360}" w:hanging="360"/></w:pPr></w:lvl>`;
    })
    .join("");
}

function nummerierung(nummerierteListen: number): string {
  const listen = Array.from(
    { length: nummerierteListen },
    (_, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`,
  ).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${ebenen(false)}</w:abstractNum>
<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${ebenen(true)}</w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${listen}
</w:numbering>`;
}

/** Ein vollständiges Word-Dokument aus Markdown. `titel` steht in den Dokumenteigenschaften. */
export function markdownZuDocx(markdown: string, titel = ""): Buffer {
  const { xml, nummerierteListen } = koerper(markdown);
  const dokument = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${xml}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1134" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const jetzt = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const dateien: Record<string, string> = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`,
    "word/_rels/document.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
</Relationships>`,
    "word/document.xml": dokument,
    "word/styles.xml": stile,
    "word/numbering.xml": nummerierung(nummerierteListen),
    "docProps/core.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${esc(titel)}</dc:title><dc:creator>ABAP-HARNESS</dc:creator>
<dcterms:created xsi:type="dcterms:W3CDTF">${jetzt}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${jetzt}</dcterms:modified>
</cp:coreProperties>`,
  };
  return schreibeZip(Object.entries(dateien).map(([name, inhalt]) => ({ name, daten: Buffer.from(inhalt, "utf8") })));
}
