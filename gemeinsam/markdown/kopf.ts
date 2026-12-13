// Der Kopf (Frontmatter) einer Markdown-Datei – für Server und Editor:
//
//   ---
//   name: abap-review
//   description: Prüft ABAP-Klassen …
//   ---
//   Inhalt …
//
// Bewusst kein YAML-Paket: Instructions und Skills brauchen nur Schlüssel auf oberster Ebene. Gelesen
// werden einfache Werte, Werte in Anführungszeichen und mehrzeilige Werte (`description: >` bzw. `|`).
// Verschachteltes (z. B. `metadata:` mit eingerückten Zeilen) bleibt als Text erhalten; der Editor zeigt es
// dann im Feld „Weitere Angaben im Kopf“.

export interface MarkdownMitKopf {
  kopf: Record<string, string>;
  /** Der Text ohne Kopf */
  inhalt: string;
}

export interface KopfTeile {
  /** Die Zeilen zwischen den beiden ---; null, wenn die Datei keinen Kopf hat */
  innen: string | null;
  /** Der Text nach dem Kopf */
  rumpf: string;
}

const kopfMuster = /^---\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;
const schluesselMuster = /^([A-Za-z][\w-]*)[ \t]*:(.*)$/;

/** Trennt Kopf und Rumpf. Ein BOM am Anfang (Windows-Editoren) würde den Kopf verdecken. */
export function trenneKopf(text: string): KopfTeile {
  const ohneBom = text.replace(/^﻿/, "");
  const treffer = ohneBom.match(kopfMuster);
  if (!treffer) return { innen: null, rumpf: ohneBom };
  return { innen: treffer[1] ?? "", rumpf: ohneBom.slice(treffer[0].length) };
}

/** Setzt Kopf und Rumpf wieder zusammen. Ohne Kopf (null) bleibt nur der Rumpf. */
export function fuegeKopfAn(innen: string | null, rumpf: string): string {
  if (innen === null) return rumpf;
  return `---\n${innen}${innen && !innen.endsWith("\n") ? "\n" : ""}---\n${rumpf}`;
}

/** Ein Eintrag im Kopf: seine Zeilen (Schlüsselzeile und eingerückte Folgezeilen) */
interface Eintrag {
  schluessel: string;
  /** Erste und letzte Zeile (Index in der Zeilenliste) */
  von: number;
  bis: number;
  /** Der Wert, wenn er sich als Text lesen lässt; null bei Verschachteltem */
  wert: string | null;
}

/** Gehört die Zeile noch zum Eintrag darüber? Listenpunkte (`- a`) dürfen in YAML auch ohne Einrückung stehen. */
function istEingerueckt(zeile: string): boolean {
  return /^[ \t]/.test(zeile) || zeile.trim() === "" || /^-([ \t]|$)/.test(zeile);
}

function ohneAnfuehrungszeichen(wert: string): string {
  if (wert.length >= 2 && wert.startsWith('"') && wert.endsWith('"')) {
    // Doppelte Anführungszeichen dürfen \n, \" usw. enthalten – das entspricht JSON
    try {
      return JSON.parse(wert);
    } catch {
      return wert.slice(1, -1);
    }
  }
  if (wert.length >= 2 && wert.startsWith("'") && wert.endsWith("'")) return wert.slice(1, -1).replace(/''/g, "'");
  return wert;
}

/** Mehrzeiliger Wert: `>` faltet die Zeilen zu einem Absatz, `|` behält die Zeilenumbrüche */
function blockWert(art: string, zeilen: string[]): string {
  const inhalt = zeilen.map((z) => z.trim());
  while (inhalt.length > 0 && inhalt[inhalt.length - 1] === "") inhalt.pop();
  if (art.startsWith("|")) return inhalt.join("\n");
  return inhalt.join(" ").replace(/ {2,}/g, " ").trim();
}

function leseEintraege(innen: string): { zeilen: string[]; eintraege: Eintrag[] } {
  const zeilen = innen.split(/\r?\n/);
  const eintraege: Eintrag[] = [];
  for (let i = 0; i < zeilen.length; i++) {
    const treffer = zeilen[i].match(schluesselMuster);
    if (!treffer) continue;
    let bis = i;
    while (bis + 1 < zeilen.length && istEingerueckt(zeilen[bis + 1]) && !schluesselMuster.test(zeilen[bis + 1])) bis++;
    // Leere Zeilen am Ende gehören nicht mehr zum Eintrag
    while (bis > i && zeilen[bis].trim() === "") bis--;
    const roh = treffer[2].trim();
    const folge = zeilen.slice(i + 1, bis + 1);
    let wert: string | null;
    if (/^[>|][-+]?$/.test(roh)) wert = blockWert(roh, folge);
    else if (roh === "" && folge.length > 0) wert = null; // verschachtelt
    else if (folge.length > 0) wert = [roh, ...folge.map((z) => z.trim())].join(" ").trim(); // umbrochener einfacher Wert
    else wert = ohneAnfuehrungszeichen(roh);
    eintraege.push({ schluessel: treffer[1], von: i, bis, wert });
    i = bis;
  }
  return { zeilen, eintraege };
}

/** Alle Werte des Kopfs, die sich als Text lesen lassen */
export function leseKopfWerte(innen: string | null): Record<string, string> {
  const werte: Record<string, string> = {};
  if (innen === null) return werte;
  for (const e of leseEintraege(innen).eintraege) if (e.wert !== null) werte[e.schluessel] = e.wert;
  return werte;
}

/** Wie bisher auf dem Server: Kopf als Werte, dazu der Text ohne Kopf */
export function leseFrontmatter(text: string): MarkdownMitKopf {
  const { innen, rumpf } = trenneKopf(text);
  return { kopf: leseKopfWerte(innen), inhalt: rumpf };
}

/** Schreibt einen Wert so, dass YAML ihn als Text liest – nur wenn nötig in Anführungszeichen. */
export function alsYamlWert(wert: string): string {
  if (wert === "") return "";
  const heikel =
    /^[\s\-?:,[\]{}#&*!|>'"%@`]/.test(wert) ||
    /\s$/.test(wert) ||
    /: |\s#|\n/.test(wert) ||
    wert.endsWith(":") ||
    /^(true|false|yes|no|on|off|null|~|[-+]?[\d.]+(e[-+]?\d+)?)$/i.test(wert);
  return heikel ? JSON.stringify(wert) : wert;
}

/**
 * Setzt einen Wert im Kopf: ersetzt die Zeilen des Eintrags, sonst kommt er ans Ende. `null` entfernt
 * den Eintrag. Alle anderen Zeilen bleiben, wie sie waren.
 */
export function setzeKopfWert(innen: string, schluessel: string, wert: string | null): string {
  return setzeKopfZeilen(innen, schluessel, wert === null ? null : [`${schluessel}: ${alsYamlWert(wert)}`.trimEnd()]);
}

/** Die Zeilen eines Eintrags (Schlüsselzeile und eingerückte Folgezeilen); null, wenn es ihn nicht gibt */
export function kopfZeilen(innen: string | null, schluessel: string): string[] | null {
  if (innen === null) return null;
  const { zeilen, eintraege } = leseEintraege(innen);
  const e = eintraege.find((e) => e.schluessel === schluessel);
  return e ? zeilen.slice(e.von, e.bis + 1) : null;
}

/** Wie setzeKopfWert, aber mit fertigen Zeilen – für Listen und Verschachteltes. `null` entfernt den Eintrag. */
export function setzeKopfZeilen(innen: string, schluessel: string, zeilenNeu: string[] | null): string {
  const { zeilen, eintraege } = leseEintraege(innen);
  const vorhanden = eintraege.find((e) => e.schluessel === schluessel);
  const neu = zeilenNeu ?? [];
  if (vorhanden) {
    zeilen.splice(vorhanden.von, vorhanden.bis - vorhanden.von + 1, ...neu);
  } else if (neu.length > 0) {
    // Vor leere Zeilen am Ende, damit der Kopf zusammenbleibt
    let stelle = zeilen.length;
    while (stelle > 0 && zeilen[stelle - 1].trim() === "") stelle--;
    zeilen.splice(stelle, 0, ...neu);
  }
  return zeilen.join("\n");
}

/** Die Zeilen des Kopfs ohne die genannten Schlüssel – das zeigt der Editor als „Weitere Angaben“ */
export function kopfOhne(innen: string | null, schluessel: string[]): string {
  if (innen === null) return "";
  const { zeilen, eintraege } = leseEintraege(innen);
  const weg = new Set<number>();
  for (const e of eintraege) if (schluessel.includes(e.schluessel)) for (let i = e.von; i <= e.bis; i++) weg.add(i);
  return zeilen
    .filter((_z, i) => !weg.has(i))
    .join("\n")
    .trim();
}

/** Gegenstück zu kopfOhne: die genannten Schlüssel aus `innen`, dahinter der übrige Text */
export function kopfMit(innen: string | null, schluessel: string[], uebrige: string): string {
  if (innen === null) return uebrige.trim();
  const { zeilen, eintraege } = leseEintraege(innen);
  const behalten = eintraege
    .filter((e) => schluessel.includes(e.schluessel))
    .sort((a, b) => schluessel.indexOf(a.schluessel) - schluessel.indexOf(b.schluessel))
    .map((e) => zeilen.slice(e.von, e.bis + 1).join("\n"));
  return [...behalten, uebrige.trim()].filter(Boolean).join("\n");
}
