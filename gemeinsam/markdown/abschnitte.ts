// Der Rumpf einer Markdown-Datei als Abschnitte – für den Abschnitts-Editor der Seite Instructions & Skills.
// Ein Abschnitt beginnt mit einer Überschrift der Ebene 1 oder 2 (# bzw. ##); tiefere Überschriften (###)
// gehören zum Text ihres Abschnitts. Was vor der ersten Überschrift steht, ist die Einleitung.
//
// Wichtig: zerlegeAbschnitte und setzeZusammen ergeben Zeichen für Zeichen denselben Text. Nur was im
// Editor geändert wird, sieht danach anders aus – die Datei bleibt sonst, wie sie war.

export interface Abschnitt {
  /** 0 = Einleitung (ohne Überschrift), sonst 1 oder 2 */
  ebene: number;
  titel: string;
  /** Die Überschriftszeile, wie sie in der Datei steht, samt Zeilenende; leer bei der Einleitung */
  zeile: string;
  /** Alles bis zur nächsten Überschrift */
  text: string;
}

const ueberschrift = /^(#{1,2})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const zaun = /^[ \t]{0,3}(`{3,}|~{3,})/;

/** Zerlegt den Rumpf. Der erste Abschnitt ist immer die Einleitung (oft leer). */
export function zerlegeAbschnitte(rumpf: string): Abschnitt[] {
  const abschnitte: Abschnitt[] = [{ ebene: 0, titel: "", zeile: "", text: "" }];
  // Zeilen samt Zeilenende, damit nichts verloren geht
  const zeilen = rumpf.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  let imCode: string | null = null;
  for (const zeile of zeilen) {
    const ohneEnde = zeile.replace(/\r?\n$/, "");
    const z = ohneEnde.match(zaun);
    if (z) {
      // Ein Codeblock endet erst mit demselben Zeichen; darin ist # keine Überschrift
      if (imCode === null) imCode = z[1][0];
      else if (z[1][0] === imCode) imCode = null;
    }
    const treffer = imCode === null && !z ? ohneEnde.match(ueberschrift) : null;
    if (treffer) abschnitte.push({ ebene: treffer[1].length, titel: treffer[2], zeile, text: "" });
    else abschnitte[abschnitte.length - 1].text += zeile;
  }
  return abschnitte;
}

export function setzeZusammen(abschnitte: Abschnitt[]): string {
  return abschnitte.map((a) => a.zeile + a.text).join("");
}

/** Der Text eines Abschnitts für das Eingabefeld: ohne Leerzeilen am Anfang und Ende */
export function sichtbarerText(abschnitt: Abschnitt): string {
  return abschnitt.text.replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd();
}

/**
 * Ein Abschnitt mit neuem Titel und Text: Überschrift, Leerzeile, Text, Leerzeile – so, wie man Markdown
 * üblicherweise schreibt. Die Überschrift bleibt Zeichen für Zeichen, wenn Titel und Ebene gleich sind.
 */
export function aendereAbschnitt(abschnitt: Abschnitt, titel: string, text: string, ebene = abschnitt.ebene): Abschnitt {
  const sauber = text.trimEnd();
  if (abschnitt.ebene === 0) return { ...abschnitt, text: sauber ? `${sauber}\n\n` : "" };
  const gleich = titel === abschnitt.titel && ebene === abschnitt.ebene && abschnitt.zeile.endsWith("\n");
  const zeile = gleich ? abschnitt.zeile : `${"#".repeat(ebene)} ${titel.trim() || "Ohne Titel"}\n`;
  return { ebene, titel: gleich ? titel : titel.trim() || "Ohne Titel", zeile, text: sauber ? `\n${sauber}\n\n` : "\n" };
}

export function neuerAbschnitt(titel: string, text: string, ebene = 2): Abschnitt {
  return aendereAbschnitt({ ebene, titel: "", zeile: "", text: "" }, titel, text, ebene);
}

/** Sorgt für eine Leerzeile, bevor der nächste Abschnitt beginnt (nach Verschieben oder Einfügen) */
function mitAbstand(abschnitt: Abschnitt): Abschnitt {
  const ganz = abschnitt.zeile + abschnitt.text;
  if (ganz === "" || ganz.endsWith("\n\n")) return abschnitt;
  return { ...abschnitt, text: abschnitt.text + (ganz.endsWith("\n") ? "\n" : "\n\n") };
}

/** Alle außer dem letzten mit Abstand – nach Verschieben, Einfügen oder Löschen */
export function ordne(abschnitte: Abschnitt[]): Abschnitt[] {
  return abschnitte.map((a, i) => (i < abschnitte.length - 1 && i > 0 ? mitAbstand(a) : a)).map((a, i) =>
    // Die Einleitung braucht nur Abstand, wenn sie Text hat
    i === 0 && a.text.trim() !== "" && abschnitte.length > 1 ? mitAbstand(a) : a,
  );
}

/** Am Ende der Datei genau ein Zeilenende – wie bei den meisten Editoren */
export function sauberesEnde(text: string): string {
  return text.trim() === "" ? text : text.replace(/\s*$/, "\n");
}
