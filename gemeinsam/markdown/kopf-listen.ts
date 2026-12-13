// Listen und einfache Zuordnungen im Kopf einer Markdown-Datei – so, wie Copilot sie in *.agent.md schreibt:
//
//   tools: ['adt/*', 'jira/ticket_lesen']      ← Liste in einer Zeile (so schreibt die App)
//   tools:                                     ← oder als Block
//     - adt/*
//   regeln:                                    ← Zuordnung, eine Ebene tief
//     adt/*: freigabe
//
// Mehr YAML braucht es nicht; was sich so nicht lesen lässt, gilt als leer.
import { alsYamlWert } from "./kopf.ts";

function ohneAnfuehrung(wert: string): string {
  const w = wert.trim();
  if (w.length >= 2 && w.startsWith("'") && w.endsWith("'")) return w.slice(1, -1).replace(/''/g, "'");
  if (w.length >= 2 && w.startsWith('"') && w.endsWith('"')) {
    try {
      return JSON.parse(w);
    } catch {
      return w.slice(1, -1);
    }
  }
  return w;
}

/** Teilt "a, 'b, c', d" an Kommas außerhalb von Anführungszeichen */
function teileListe(text: string): string[] {
  const teile: string[] = [];
  let aktuell = "";
  let zeichen: string | null = null;
  for (const z of text) {
    if (zeichen) {
      if (z === zeichen) zeichen = null;
    } else if (z === "'" || z === '"') zeichen = z;
    else if (z === ",") {
      teile.push(aktuell);
      aktuell = "";
      continue;
    }
    aktuell += z;
  }
  teile.push(aktuell);
  return teile.map(ohneAnfuehrung).filter((t) => t !== "");
}

/**
 * Die Werte einer Liste aus den Zeilen eines Eintrags (siehe kopfZeilen). Ein einzelner Wert
 * (`tools: adt/*`) zählt als Liste mit einem Eintrag.
 */
export function leseListe(zeilen: string[]): string[] {
  const erste = zeilen[0].slice(zeilen[0].indexOf(":") + 1).trim();
  const folge = zeilen.slice(1).map((z) => z.trim()).filter((z) => z !== "" && !z.startsWith("#"));
  if (erste.startsWith("[")) {
    // Auch über mehrere Zeilen: [ 'a',\n 'b' ]
    const ganz = [erste, ...folge].join(" ");
    const ende = ganz.lastIndexOf("]");
    return teileListe(ganz.slice(1, ende < 0 ? undefined : ende));
  }
  if (erste !== "") return [ohneAnfuehrung(erste)];
  return folge.filter((z) => z.startsWith("-")).map((z) => ohneAnfuehrung(z.slice(1)));
}

/** Schlüssel und Werte einer Zuordnung eine Ebene tief */
export function leseZuordnung(zeilen: string[]): Record<string, string> {
  const werte: Record<string, string> = {};
  for (const zeile of zeilen.slice(1)) {
    const z = zeile.trim();
    if (z === "" || z.startsWith("#")) continue;
    // Der Schlüssel darf in Anführungszeichen stehen und selbst einen Doppelpunkt enthalten
    const treffer = z.match(/^('(?:[^']|'')*'|"(?:[^"\\]|\\.)*"|[^:]+?)[ \t]*:[ \t]*(.*)$/);
    if (treffer) werte[ohneAnfuehrung(treffer[1])] = ohneAnfuehrung(treffer[2]);
  }
  return werte;
}

/** Ein Listenwert, wie Copilot ihn schreibt: immer in einfachen Anführungszeichen */
function listenWert(wert: string): string {
  return `'${wert.replace(/'/g, "''")}'`;
}

/** Zeilen für eine Liste in einer Zeile, z. B. tools: ['adt/*'] */
export function listenZeilen(schluessel: string, werte: string[]): string[] {
  return [`${schluessel}: [${werte.map(listenWert).join(", ")}]`];
}

/** Zeilen für eine Zuordnung, eingerückt mit zwei Leerzeichen */
export function zuordnungsZeilen(schluessel: string, werte: Record<string, string>): string[] {
  return [`${schluessel}:`, ...Object.entries(werte).map(([k, w]) => `  ${alsYamlWert(k)}: ${alsYamlWert(w)}`)];
}
