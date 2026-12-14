// Import: eine Datei (.md = Instruction, .zip/.skill = Skill) oder einen ganzen Skill-Ordner wählen – als
// kleines Menü hinter dem Hochladen-Symbol.
// Gibt es Instruction oder Skill schon, fragt die App: ersetzen oder unter anderem Namen importieren.
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import type { InstructionsUebersicht } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";
import { alsBase64 } from "../../dateien-lesen.ts";
import { MehrMenue } from "../MehrMenue.tsx";

interface Eigenschaften {
  deaktiviert: boolean;
  /** Nach dem Import: neue Übersicht und was geöffnet werden soll */
  importiert: (uebersicht: InstructionsUebersicht, was: "instruction" | "skill", pfad: string) => void;
  meldeFehler: (text: string | null) => void;
}

export function ImportKnoepfe({ deaktiviert, importiert, meldeFehler }: Eigenschaften) {
  const datei = useRef<HTMLInputElement>(null);
  const ordner = useRef<HTMLInputElement>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);

  // Ordnerwahl kennt React nicht als Eigenschaft – deshalb direkt am Element
  useEffect(() => ordner.current?.setAttribute("webkitdirectory", ""), []);

  async function importiere(dateien: File[]) {
    if (dateien.length === 0) return;
    setBeschaeftigt(true);
    meldeFehler(null);
    try {
      const inhalte = await Promise.all(
        dateien.map(async (d) => ({ pfad: d.webkitRelativePath || d.name, base64: (await alsBase64(d)).base64 })),
      );
      let { ergebnis, uebersicht } = await api.importiere(inhalte);
      if (ergebnis.art === "konflikt") {
        if (confirm(`${ergebnis.meldung}\n\nOK = ersetzen, Abbrechen = unter anderem Namen importieren`)) {
          ({ ergebnis, uebersicht } = await api.importiere(inhalte, { ersetzen: true }));
        } else {
          const name = prompt("Unter welchem Namen importieren? (Kleinbuchstaben, Ziffern, - und _)");
          if (!name?.trim()) return;
          ({ ergebnis, uebersicht } = await api.importiere(inhalte, { name: name.trim() }));
        }
      }
      if (ergebnis.art === "konflikt") throw new Error(ergebnis.meldung);
      importiert(uebersicht, ergebnis.was, ergebnis.pfad);
    } catch (e) {
      meldeFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  const auswahl = (e: ChangeEvent<HTMLInputElement>) => {
    const dateien = Array.from(e.target.files ?? []);
    e.target.value = "";
    importiere(dateien);
  };

  return (
    <>
      <input ref={datei} type="file" accept=".md,.zip,.skill" hidden onChange={auswahl} />
      <input ref={ordner} type="file" multiple hidden onChange={auswahl} />
      <MehrMenue
        zeichen="hochladen"
        titel="Importieren"
        eintraege={[
          { titel: "Datei (.md, .zip, .skill)", zeichen: "datei", aktion: () => datei.current?.click(), deaktiviert: deaktiviert || beschaeftigt },
          { titel: "Skill-Ordner", zeichen: "ordner", aktion: () => ordner.current?.click(), deaktiviert: deaktiviert || beschaeftigt },
        ]}
      />
    </>
  );
}
