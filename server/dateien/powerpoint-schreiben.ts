// Schreibt eine PowerPoint-Datei (pptx) aus Folien – für das Werkzeug powerpoint_erstellen. Ohne Zusatzpaket:
// pptx ist wie docx und xlsx ein ZIP-Archiv mit XML, gepackt mit schreibeZip.
// Jede Folie hat einen Titel und Inhalt als Markdown: Aufzählungen und nummerierte Listen (auch eingerückt),
// Absätze, Zwischenüberschriften, Tabellen, Codeblöcke, Zitate und im Text **fett**, *kursiv*, `Code`.
// Folien ohne Inhalt werden Abschnittsfolien (Titel mittig). Format 16:9, schlichtes Design.
// Die Schriftgröße wird je Folie geschätzt, damit der Inhalt passt – PowerPoint selbst passt beim Öffnen
// nichts an. Bilder und Sprechernotizen nicht.
import { istTrennzeile, zellen, zerlegeText, type Lauf } from "./word-schreiben.ts";
import { schreibeZip } from "./zip.ts";

export interface Folie {
  titel: string;
  /** Markdown */
  inhalt?: string;
}

const esc = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

// Maße in EMU (1 pt = 12 700 EMU); Folie 16:9
const pt = 12_700;
const breite = 12_192_000;
const hoehe = 6_858_000;
const rand = 457_200;
const innenBreite = breite - 2 * rand;
const inhaltOben = 1_402_080;
const inhaltHoehe = hoehe - rand - inhaltOben;
const einzug = 342_900;

const farbeTitel = "1F3864";
const farbeAkzent = "4472C4";
const farbeLeise = "595959";

// ---------------------------------------------------------------------------------------------------------
// Markdown → Blöcke

interface Absatz {
  art: "text" | "punkt" | "nummer" | "ueberschrift" | "code" | "zitat";
  ebene: number;
  laeufe: Lauf[];
}

type Block = { art: "absaetze"; absaetze: Absatz[] } | { art: "tabelle"; zeilen: string[][] };

export function bloecke(markdown: string): Block[] {
  const zeilen = markdown.replace(/\r\n?/g, "\n").split("\n");
  const ergebnis: Block[] = [];
  let absatzZeilen: string[] = [];

  const absaetze = (): Absatz[] => {
    const letzter = ergebnis.at(-1);
    if (letzter?.art === "absaetze") return letzter.absaetze;
    const neu: Block = { art: "absaetze", absaetze: [] };
    ergebnis.push(neu);
    return neu.absaetze;
  };
  const schliesseAbsatz = () => {
    if (absatzZeilen.length > 0) absaetze().push({ art: "text", ebene: 0, laeufe: zerlegeText(absatzZeilen.join(" ")) });
    absatzZeilen = [];
  };

  for (let i = 0; i < zeilen.length; i++) {
    const zeile = zeilen[i];
    if (!zeile.trim()) {
      schliesseAbsatz();
      continue;
    }
    const codeStart = zeile.match(/^\s*(```|~~~)/);
    if (codeStart) {
      schliesseAbsatz();
      while (++i < zeilen.length && !zeilen[i].trim().startsWith(codeStart[1])) absaetze().push({ art: "code", ebene: 0, laeufe: zeilen[i] ? [{ text: zeilen[i] }] : [] });
      continue;
    }
    const ueberschrift = zeile.match(/^#{1,6}\s+(.*?)\s*#*$/);
    if (ueberschrift) {
      schliesseAbsatz();
      absaetze().push({ art: "ueberschrift", ebene: 0, laeufe: zerlegeText(ueberschrift[1]) });
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(zeile)) {
      schliesseAbsatz();
      continue;
    }
    if (zeile.trim().startsWith("|") && i + 1 < zeilen.length && istTrennzeile(zeilen[i + 1])) {
      schliesseAbsatz();
      const reihen = [zellen(zeile)];
      i++;
      while (i + 1 < zeilen.length && zeilen[i + 1].trim().startsWith("|")) reihen.push(zellen(zeilen[++i]));
      ergebnis.push({ art: "tabelle", zeilen: reihen });
      continue;
    }
    const liste = zeile.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (liste) {
      schliesseAbsatz();
      const ebene = Math.min(Math.floor(liste[1].replace(/\t/g, "  ").length / 2), 3);
      absaetze().push({ art: /\d/.test(liste[2]) ? "nummer" : "punkt", ebene, laeufe: zerlegeText(liste[3]) });
      continue;
    }
    if (zeile.startsWith(">")) {
      schliesseAbsatz();
      absaetze().push({ art: "zitat", ebene: 0, laeufe: zerlegeText(zeile.replace(/^>\s?/, "")) });
      continue;
    }
    absatzZeilen.push(zeile.trim());
  }
  schliesseAbsatz();
  return ergebnis;
}

// ---------------------------------------------------------------------------------------------------------
// Schriftgröße schätzen: grob ein halbes Geviert je Zeichen, 1,2 Zeilenhöhe

const textLaenge = (laeufe: Lauf[]) => laeufe.reduce((s, l) => s + l.text.length, 0);
const zeilenZahl = (zeichen: number, groesse: number, platzPt: number) => Math.max(1, Math.ceil((zeichen * groesse * 0.5) / Math.max(platzPt, 50)));

function absatzGroesse(a: Absatz, groesse: number): number {
  return a.art === "code" ? Math.max(10, Math.round(groesse * 0.75)) : a.art === "ueberschrift" ? groesse + 2 : groesse;
}

function absatzEinzug(a: Absatz): number {
  return a.art === "punkt" || a.art === "nummer" ? einzug * (a.ebene + 1) : a.art === "zitat" ? einzug : 0;
}

/** Abstand davor in pt; Zeilen eines Codeblocks stehen dicht, der Block selbst hat Abstand */
function absatzAbstand(a: Absatz, vorher: Absatz | undefined, groesse: number): number {
  if (a.art === "code") return vorher?.art === "code" ? 0 : groesse * 0.5;
  return a.art === "ueberschrift" ? groesse * 0.6 : groesse * 0.3;
}

function absaetzeHoehePt(absaetze: Absatz[], groesse: number): number {
  return absaetze.reduce((summe, a, i) => {
    const g = absatzGroesse(a, groesse);
    const platz = (innenBreite - absatzEinzug(a)) / pt - 15;
    return summe + zeilenZahl(textLaenge(a.laeufe), g, platz) * g * 1.2 + absatzAbstand(a, absaetze[i - 1], groesse);
  }, 15);
}

const tabellenGroesse = (groesse: number) => Math.max(10, groesse - 4);

/** Spaltenbreiten nach dem längsten Inhalt, in EMU */
function spaltenBreiten(zeilen: string[][]): number[] {
  const spalten = Math.max(...zeilen.map((z) => z.length));
  const gewichte = Array.from({ length: spalten }, (_, s) => Math.min(40, Math.max(4, ...zeilen.map((z) => (z[s] ?? "").length))));
  const summe = gewichte.reduce((a, b) => a + b, 0);
  return gewichte.map((g) => Math.floor((innenBreite * g) / summe));
}

function reihenHoehenPt(zeilen: string[][], groesse: number): number[] {
  const g = tabellenGroesse(groesse);
  const breiten = spaltenBreiten(zeilen);
  return zeilen.map((z) => Math.max(...breiten.map((b, s) => zeilenZahl(textLaenge(zerlegeText(z[s] ?? "")), g, b / pt - 15))) * g * 1.2 + 8);
}

function blockHoehePt(block: Block, groesse: number): number {
  return block.art === "absaetze" ? absaetzeHoehePt(block.absaetze, groesse) : reihenHoehenPt(block.zeilen, groesse).reduce((a, b) => a + b, 0);
}

const abstandZwischenBloecken = 12;

/** Größte Schrift, bei der alles auf die Folie passt; sonst die kleinste */
export function passendeGroesse(liste: Block[]): number {
  const verfuegbar = inhaltHoehe / pt;
  const kandidaten = [24, 20, 18, 16, 14, 12];
  return kandidaten.find((g) => liste.reduce((s, b) => s + blockHoehePt(b, g), 0) + abstandZwischenBloecken * (liste.length - 1) <= verfuegbar) ?? kandidaten.at(-1)!;
}

// ---------------------------------------------------------------------------------------------------------
// XML der Folien

interface LaufArt {
  fett?: boolean;
  kursiv?: boolean;
  farbe?: string;
}

function laufXml(lauf: Lauf, groesse: number, art: LaufArt = {}): string {
  const attribute = [`lang="de-DE"`, `sz="${Math.round(groesse * 100)}"`, (lauf.fett || art.fett) && `b="1"`, (lauf.kursiv || art.kursiv) && `i="1"`, `dirty="0"`];
  const farbe = art.farbe ? `<a:solidFill><a:srgbClr val="${art.farbe}"/></a:solidFill>` : "";
  const schrift = lauf.code ? '<a:latin typeface="Consolas"/><a:cs typeface="Consolas"/>' : "";
  return `<a:r><a:rPr ${attribute.filter(Boolean).join(" ")}>${farbe}${schrift}</a:rPr><a:t>${esc(lauf.text)}</a:t></a:r>`;
}

function absatzXml(a: Absatz, vorher: Absatz | undefined, groesse: number): string {
  const g = absatzGroesse(a, groesse);
  const abstand = `<a:spcBef><a:spcPts val="${Math.round(absatzAbstand(a, vorher, groesse) * 100)}"/></a:spcBef>`;
  let aufzaehlung = "<a:buNone/>";
  if (a.art === "punkt") aufzaehlung = `<a:buFont typeface="Arial"/><a:buChar char="${["•", "–", "▪", "–"][a.ebene]}"/>`;
  if (a.art === "nummer") aufzaehlung = `<a:buFont typeface="+mj-lt"/><a:buAutoNum type="${a.ebene % 2 === 0 ? "arabicPeriod" : "alphaLcPeriod"}"/>`;
  const liste = a.art === "punkt" || a.art === "nummer";
  const pPr = `<a:pPr marL="${absatzEinzug(a)}" indent="${liste ? -einzug : 0}">${abstand}${aufzaehlung}</a:pPr>`;
  const art: LaufArt = a.art === "ueberschrift" ? { fett: true, farbe: farbeTitel } : a.art === "zitat" ? { kursiv: true, farbe: farbeLeise } : {};
  const laeufe = a.art === "code" ? a.laeufe.map((l) => ({ ...l, code: true })) : a.laeufe;
  const ende = `<a:endParaRPr lang="de-DE" sz="${Math.round(g * 100)}" dirty="0"/>`;
  return `<a:p>${pPr}${laeufe.map((l) => laufXml(l, g, art)).join("")}${ende}</a:p>`;
}

const ort = (x: number, y: number, cx: number, cy: number) => `<a:xfrm><a:off x="${Math.round(x)}" y="${Math.round(y)}"/><a:ext cx="${Math.round(cx)}" cy="${Math.round(cy)}"/></a:xfrm>`;

function textFeld(id: number, name: string, x: number, y: number, cx: number, cy: number, absaetzeXml: string, anker = "t"): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${ort(x, y, cx, cy)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" rIns="0" tIns="0" bIns="0" anchor="${anker}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${absaetzeXml}</p:txBody></p:sp>`;
}

function balken(id: number, x: number, y: number, cx: number, cy: number): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Linie"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${ort(x, y, cx, cy)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${farbeAkzent}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
}

function titelAbsatz(text: string, groesse: number, farbe: string, fett: boolean, ausrichtung = "l"): string {
  const laeufe = zerlegeText(text);
  return `<a:p><a:pPr algn="${ausrichtung}"/>${laeufe.map((l) => laufXml(l, groesse, { fett, farbe })).join("")}<a:endParaRPr lang="de-DE" sz="${groesse * 100}" dirty="0"/></a:p>`;
}

function tabelleXml(id: number, y: number, zeilen: string[][], groesse: number): string {
  const g = tabellenGroesse(groesse);
  const breiten = spaltenBreiten(zeilen);
  const hoehen = reihenHoehenPt(zeilen, groesse);
  const raster = breiten.map((b) => `<a:gridCol w="${b}"/>`).join("");
  const reihen = zeilen
    .map((zeile, z) => {
      const zellenXml = breiten
        .map((_, s) => {
          const laeufe = zerlegeText(zeile[s] ?? "").map((l) => laufXml(l, g));
          return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${laeufe.join("")}<a:endParaRPr lang="de-DE" sz="${g * 100}" dirty="0"/></a:p></a:txBody><a:tcPr/></a:tc>`;
        })
        .join("");
      return `<a:tr h="${Math.round(hoehen[z] * pt)}">${zellenXml}</a:tr>`;
    })
    .join("");
  const gesamt = hoehen.reduce((a, b) => a + b, 0) * pt;
  // Die Formatvorlage „Mittlere Formatvorlage 2 – Akzent 1“ kennt PowerPoint von selbst
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Tabelle ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${rand}" y="${Math.round(y)}"/><a:ext cx="${breiten.reduce((a, b) => a + b, 0)}" cy="${Math.round(gesamt)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"><a:tableStyleId>${tabellenStil}</a:tableStyleId></a:tblPr><a:tblGrid>${raster}</a:tblGrid>${reihen}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

const tabellenStil = "{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}";

const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const leereGruppe =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

function folieXml(formen: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld ${ns}><p:cSld><p:spTree>${leereGruppe}${formen}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

/** Titelfolie bzw. Abschnittsfolie: Titel mittig, darunter optional ein Untertitel */
function titelFolie(titel: string, untertitel: string): string {
  const titelHoehe = 1_600_000;
  const y = hoehe / 2 - titelHoehe;
  let formen = textFeld(2, "Titel", rand * 2, y, breite - 4 * rand, titelHoehe, titelAbsatz(titel, titel.length > 60 ? 32 : 40, farbeTitel, true, "ctr"), "b");
  formen += balken(3, breite / 2 - 457_200, hoehe / 2 + 120_000, 914_400, 38_100);
  if (untertitel.trim()) formen += textFeld(4, "Untertitel", rand * 2, hoehe / 2 + 360_000, breite - 4 * rand, 1_000_000, titelAbsatz(untertitel, 20, farbeLeise, false, "ctr"));
  return folieXml(formen);
}

function inhaltsFolie(folie: Folie): string {
  const titelGroesse = folie.titel.length > 80 ? 22 : folie.titel.length > 50 ? 26 : 30;
  let formen = textFeld(2, "Titel", rand, 365_760, innenBreite, 822_960, titelAbsatz(folie.titel, titelGroesse, farbeTitel, true), "b");
  formen += balken(3, rand, 1_234_440, 914_400, 38_100);

  const liste = bloecke(folie.inhalt ?? "");
  const groesse = passendeGroesse(liste);
  let y = inhaltOben;
  let id = 4;
  liste.forEach((block, i) => {
    const geschaetzt = blockHoehePt(block, groesse) * pt;
    if (block.art === "tabelle") formen += tabelleXml(id++, y, block.zeilen, groesse);
    else {
      // Das letzte Textfeld reicht bis unten – passt die Schätzung nicht ganz, läuft der Text nicht über andere Formen
      const feldHoehe = i === liste.length - 1 ? Math.max(geschaetzt, hoehe - rand - y) : geschaetzt;
      formen += textFeld(id++, `Inhalt ${i + 1}`, rand, y, innenBreite, feldHoehe, block.absaetze.map((a, j) => absatzXml(a, block.absaetze[j - 1], groesse)).join(""));
    }
    y += geschaetzt + abstandZwischenBloecken * pt;
  });
  return folieXml(formen);
}

// ---------------------------------------------------------------------------------------------------------
// Feste Teile: Design, Folienmaster, Layout

const design = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="ABAP-HARNESS"><a:themeElements>
<a:clrScheme name="ABAP-HARNESS"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="${farbeTitel}"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="${farbeAkzent}"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme>
<a:fontScheme name="ABAP-HARNESS"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>
<a:fmtScheme name="ABAP-HARNESS"><a:fillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${'<a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>'.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${"<a:effectStyle><a:effectLst/></a:effectStyle>".repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:bgFillStyleLst></a:fmtScheme>
</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;

const textStil = (tag: string) =>
  `<${tag}><a:lvl1pPr><a:defRPr sz="1800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr></${tag}>`;

const master = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster ${ns}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${leereGruppe}</p:spTree></p:cSld>
<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
<p:txStyles>${textStil("p:titleStyle")}${textStil("p:bodyStyle")}${textStil("p:otherStyle")}</p:txStyles></p:sldMaster>`;

const layout = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout ${ns} type="blank" preserve="1"><p:cSld name="Leer"><p:spTree>${leereGruppe}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

const beziehung = (id: string, art: string, ziel: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${art}" Target="${ziel}"/>`;
const beziehungen = (eintraege: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${eintraege}</Relationships>`;
const pml = "application/vnd.openxmlformats-officedocument.presentationml";

/**
 * Eine vollständige PowerPoint-Datei. Mit `titel` beginnt sie mit einer Titelfolie (und `untertitel`).
 * Ohne Folien und ohne Titel entsteht eine leere Titelfolie.
 */
export function folienZuPptx(folien: Folie[], titel = "", untertitel = ""): Buffer {
  const xml: string[] = [];
  if (titel.trim() || folien.length === 0) xml.push(titelFolie(titel, untertitel));
  for (const folie of folien) xml.push((folie.inhalt ?? "").trim() ? inhaltsFolie(folie) : titelFolie(folie.titel, ""));

  const jetzt = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const dateien: Record<string, string> = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/ppt/presentation.xml" ContentType="${pml}.presentation.main+xml"/>
<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${pml}.slideMaster+xml"/>
<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${pml}.slideLayout+xml"/>
<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
<Override PartName="/ppt/presProps.xml" ContentType="${pml}.presProps+xml"/>
<Override PartName="/ppt/tableStyles.xml" ContentType="${pml}.tableStyles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
${xml.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${pml}.slide+xml"/>`).join("\n")}
</Types>`,
    "_rels/.rels": beziehungen(
      beziehung("rId1", "officeDocument", "ppt/presentation.xml") +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>',
    ),
    "ppt/presentation.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation ${ns} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${xml
      .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 5}"/>`)
      .join("")}</p:sldIdLst><p:sldSz cx="${breite}" cy="${hoehe}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:lvl1pPr><a:defRPr sz="1800"><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr></p:defaultTextStyle></p:presentation>`,
    "ppt/_rels/presentation.xml.rels": beziehungen(
      beziehung("rId1", "slideMaster", "slideMasters/slideMaster1.xml") +
        beziehung("rId2", "theme", "theme/theme1.xml") +
        beziehung("rId3", "presProps", "presProps.xml") +
        beziehung("rId4", "tableStyles", "tableStyles.xml") +
        xml.map((_, i) => beziehung(`rId${i + 5}`, "slide", `slides/slide${i + 1}.xml`)).join(""),
    ),
    "ppt/presProps.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:presentationPr ${ns}/>`,
    "ppt/tableStyles.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="${tabellenStil}"/>`,
    "ppt/theme/theme1.xml": design,
    "ppt/slideMasters/slideMaster1.xml": master,
    "ppt/slideMasters/_rels/slideMaster1.xml.rels": beziehungen(beziehung("rId1", "slideLayout", "../slideLayouts/slideLayout1.xml") + beziehung("rId2", "theme", "../theme/theme1.xml")),
    "ppt/slideLayouts/slideLayout1.xml": layout,
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": beziehungen(beziehung("rId1", "slideMaster", "../slideMasters/slideMaster1.xml")),
    "docProps/core.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${esc(titel)}</dc:title><dc:creator>ABAP-HARNESS</dc:creator>
<dcterms:created xsi:type="dcterms:W3CDTF">${jetzt}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${jetzt}</dcterms:modified>
</cp:coreProperties>`,
  };
  xml.forEach((inhalt, i) => {
    dateien[`ppt/slides/slide${i + 1}.xml`] = inhalt;
    dateien[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = beziehungen(beziehung("rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"));
  });
  return schreibeZip(Object.entries(dateien).map(([name, inhalt]) => ({ name, daten: Buffer.from(inhalt, "utf8") })));
}
