// Schreibt eine Excel-Datei (xlsx) aus Tabellenblättern – für das Werkzeug excel_erstellen (E-161). Ohne
// Zusatzpaket: xlsx ist ein ZIP-Archiv mit XML, gepackt mit schreibeZip.
// Die erste Zeile jedes Blatts ist die Kopfzeile: fett, fixiert, mit Filter. Spaltenbreiten nach dem Inhalt.
// Zahlen bleiben Zahlen; Text, der nach Zahl aussieht, aber mit 0 beginnt (Materialnummer 000123),
// bleibt Text – sonst gingen die Nullen verloren.
import { schreibeZip } from "./zip.ts";

export type Zelle = string | number | boolean | null;

export interface Blatt {
  name: string;
  zeilen: Zelle[][];
}

const esc = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // Steuerzeichen außer Tab und Zeilenumbruch sind in XML nicht erlaubt
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

/** Spaltenbuchstaben: 0 → A, 25 → Z, 26 → AA */
export function spalte(nr: number): string {
  let text = "";
  for (let n = nr + 1; n > 0; n = Math.floor((n - 1) / 26)) text = String.fromCharCode(65 + ((n - 1) % 26)) + text;
  return text;
}

/** Text, der eine Zahl ist (ohne führende Null, mit Punkt als Dezimalzeichen) */
const zahlText = /^-?(0|[1-9]\d*)(\.\d+)?$/;

function zelleXml(wert: Zelle, ort: string, stil: number): string {
  const s = stil ? ` s="${stil}"` : "";
  if (wert === null || wert === "") return "";
  if (typeof wert === "number" && Number.isFinite(wert)) return `<c r="${ort}"${s}><v>${wert}</v></c>`;
  if (typeof wert === "boolean") return `<c r="${ort}"${s} t="b"><v>${wert ? 1 : 0}</v></c>`;
  const text = String(wert);
  if (zahlText.test(text) && text.length < 16) return `<c r="${ort}"${s}><v>${text}</v></c>`;
  return `<c r="${ort}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>`;
}

/** Blattnamen: höchstens 31 Zeichen, ohne : \ / ? * [ ], eindeutig */
function blattNamen(blaetter: Blatt[]): string[] {
  const vergeben = new Set<string>();
  return blaetter.map((b, i) => {
    const basis = (b.name || `Blatt${i + 1}`).replace(/[:\\/?*[\]]/g, " ").trim().slice(0, 31) || `Blatt${i + 1}`;
    let name = basis;
    for (let n = 2; vergeben.has(name.toLowerCase()); n++) name = `${basis.slice(0, 31 - String(n).length - 1)} ${n}`;
    vergeben.add(name.toLowerCase());
    return name;
  });
}

function blattXml(blatt: Blatt): string {
  const zeilen = blatt.zeilen;
  const spalten = Math.max(1, ...zeilen.map((z) => z.length));
  const breiten = Array.from({ length: spalten }, (_, s) => {
    const laengste = Math.max(4, ...zeilen.map((z) => String(z[s] ?? "").split("\n")[0].length));
    return Math.min(60, laengste + 2);
  });
  const cols = breiten.map((b, s) => `<col min="${s + 1}" max="${s + 1}" width="${b}" customWidth="1"/>`).join("");
  const reihen = zeilen
    .map((zeile, z) => `<row r="${z + 1}">${zeile.map((wert, s) => zelleXml(wert, `${spalte(s)}${z + 1}`, z === 0 ? 1 : 0)).join("")}</row>`)
    .join("");
  const mitKopf = zeilen.length > 1;
  const fixiert = mitKopf ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : "";
  const filter = mitKopf ? `<autoFilter ref="A1:${spalte(spalten - 1)}${zeilen.length}"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${fixiert}<cols>${cols}</cols><sheetData>${reihen}</sheetData>${filter}</worksheet>`;
}

/** Excel merkt sich den Bereich eines Filters zusätzlich als versteckten Namen je Blatt */
function filterNamen(blaetter: Blatt[], namen: string[]): string {
  const eintraege = blaetter.flatMap((b, i) => {
    if (b.zeilen.length < 2) return [];
    const letzte = spalte(Math.max(1, ...b.zeilen.map((z) => z.length)) - 1);
    const blatt = esc(namen[i].replace(/'/g, "''"));
    return [`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${blatt}'!$A$1:$${letzte}$${b.zeilen.length}</definedName>`];
  });
  return eintraege.length > 0 ? `<definedNames>${eintraege.join("")}</definedNames>` : "";
}

/** Eine vollständige Excel-Datei; ohne Blätter ein leeres Blatt */
export function tabellenZuXlsx(blaetter: Blatt[]): Buffer {
  const liste = blaetter.length > 0 ? blaetter : [{ name: "Blatt1", zeilen: [] }];
  const namen = blattNamen(liste);
  const dateien: Record<string, string> = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${liste.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("\n")}
</Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${namen
      .map((name, i) => `<sheet name="${esc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join("")}</sheets>${filterNamen(liste, namen)}</workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${liste.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("\n")}
<Relationship Id="rId${liste.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    "xl/styles.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`,
  };
  liste.forEach((blatt, i) => (dateien[`xl/worksheets/sheet${i + 1}.xml`] = blattXml(blatt)));
  return schreibeZip(Object.entries(dateien).map(([name, inhalt]) => ({ name, daten: Buffer.from(inhalt, "utf8") })));
}
