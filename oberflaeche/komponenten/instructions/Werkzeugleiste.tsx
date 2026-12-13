// Knöpfe über einem Textfeld, die Markdown einfügen: fett, kursiv, Code, Listen, Checkliste, Codeblock,
// Tabelle, Link. Sie arbeiten mit der Markierung im Textfeld – so wie man es aus Word oder Confluence kennt,
// nur dass in der Datei Markdown steht.
import type { RefObject } from "react";

type Aktion =
  /** Markierung einrahmen, z. B. **fett** */
  | { art: "rahmen"; vor: string; nach: string; platzhalter: string }
  /** Jede markierte Zeile bekommt einen Anfang, z. B. "- " */
  | { art: "zeilen"; anfang: (nr: number) => string }
  /** Block an der Stelle einfügen */
  | { art: "block"; text: string };

const knoepfe: { titel: string; zeichen: string; aktion: Aktion }[] = [
  { titel: "Fett", zeichen: "B", aktion: { art: "rahmen", vor: "**", nach: "**", platzhalter: "fett" } },
  { titel: "Kursiv", zeichen: "I", aktion: { art: "rahmen", vor: "*", nach: "*", platzhalter: "kursiv" } },
  { titel: "Code im Text", zeichen: "</>", aktion: { art: "rahmen", vor: "`", nach: "`", platzhalter: "code" } },
  { titel: "Überschrift (Ebene 3, bleibt im Abschnitt)", zeichen: "H3", aktion: { art: "zeilen", anfang: () => "### " } },
  { titel: "Liste", zeichen: "•", aktion: { art: "zeilen", anfang: () => "- " } },
  { titel: "Nummerierte Liste", zeichen: "1.", aktion: { art: "zeilen", anfang: (nr) => `${nr + 1}. ` } },
  { titel: "Checkliste", zeichen: "☐", aktion: { art: "zeilen", anfang: () => "- [ ] " } },
  { titel: "Zitat / Hinweis", zeichen: "❝", aktion: { art: "zeilen", anfang: () => "> " } },
  { titel: "Codeblock", zeichen: "{ }", aktion: { art: "block", text: "```\n…\n```" } },
  { titel: "Tabelle", zeichen: "▦", aktion: { art: "block", text: "| Spalte | Spalte |\n|---|---|\n| … | … |" } },
  { titel: "Link", zeichen: "🔗", aktion: { art: "rahmen", vor: "[", nach: "](https://)", platzhalter: "Text" } },
];

function wendeAn(text: string, von: number, bis: number, aktion: Aktion): { text: string; von: number; bis: number } {
  if (aktion.art === "rahmen") {
    const markiert = text.slice(von, bis) || aktion.platzhalter;
    const neu = text.slice(0, von) + aktion.vor + markiert + aktion.nach + text.slice(bis);
    return { text: neu, von: von + aktion.vor.length, bis: von + aktion.vor.length + markiert.length };
  }
  if (aktion.art === "zeilen") {
    const anfang = text.lastIndexOf("\n", von - 1) + 1;
    const ende = text.indexOf("\n", bis) === -1 ? text.length : text.indexOf("\n", bis);
    const zeilen = text.slice(anfang, ende).split("\n").map((z, i) => aktion.anfang(i) + z);
    const block = zeilen.join("\n");
    return { text: text.slice(0, anfang) + block + text.slice(ende), von: anfang, bis: anfang + block.length };
  }
  // Block in eigene Zeilen setzen
  const davor = von > 0 && text[von - 1] !== "\n" ? "\n\n" : "";
  const danach = bis < text.length && text[bis] !== "\n" ? "\n\n" : "";
  const neu = text.slice(0, von) + davor + aktion.text + danach + text.slice(bis);
  const start = von + davor.length;
  return { text: neu, von: start, bis: start + aktion.text.length };
}

export function Werkzeugleiste({ feld, aendere }: { feld: RefObject<HTMLTextAreaElement | null>; aendere: (text: string) => void }) {
  function klick(aktion: Aktion) {
    const element = feld.current;
    if (!element) return;
    const ergebnis = wendeAn(element.value, element.selectionStart, element.selectionEnd, aktion);
    aendere(ergebnis.text);
    // Nach dem Neuzeichnen die Markierung wieder setzen, damit man gleich weiterschreiben kann
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(ergebnis.von, ergebnis.bis);
    });
  }

  return (
    <div className="md-werkzeugleiste" role="toolbar" aria-label="Formatieren">
      {knoepfe.map((k) => (
        <button key={k.titel} type="button" title={k.titel} onMouseDown={(e) => e.preventDefault()} onClick={() => klick(k.aktion)}>
          {k.zeichen}
        </button>
      ))}
    </div>
  );
}
