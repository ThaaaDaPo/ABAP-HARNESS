// Import eines Agenten: eine *.agent.md aus Eclipse, VS Code oder dieser App (E-145).
// Gibt es ihn schon, fragt die App: ersetzen oder unter anderem Namen importieren.
import { useRef, useState, type ChangeEvent } from "react";
import * as api from "../../api.ts";
import { alsBase64 } from "../../dateien-lesen.ts";
import { Zeichen } from "../Zeichen.tsx";

interface Eigenschaften {
  deaktiviert: boolean;
  /** Nach dem Import: Kennung des neuen Agenten und was die App nicht übernommen hat */
  importiert: (id: string, verworfen: string[]) => void;
  meldeFehler: (text: string | null) => void;
}

export function AgentImport({ deaktiviert, importiert, meldeFehler }: Eigenschaften) {
  const eingabe = useRef<HTMLInputElement>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);

  async function importiere(datei: File) {
    setBeschaeftigt(true);
    meldeFehler(null);
    try {
      const inhalt = { pfad: datei.name, base64: (await alsBase64(datei)).base64 };
      let ergebnis = await api.importiereAgent(inhalt);
      if (ergebnis.art === "konflikt") {
        if (confirm(`${ergebnis.meldung}\n\nOK = ersetzen, Abbrechen = unter anderem Namen importieren`)) {
          ergebnis = await api.importiereAgent(inhalt, { ersetzen: true });
        } else {
          const name = prompt("Unter welchem Namen importieren?");
          if (!name?.trim()) return;
          ergebnis = await api.importiereAgent(inhalt, { name: name.trim() });
        }
      }
      if (ergebnis.art === "konflikt") throw new Error(ergebnis.meldung);
      importiert(ergebnis.id, ergebnis.verworfen);
    } catch (e) {
      meldeFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  const auswahl = (e: ChangeEvent<HTMLInputElement>) => {
    const datei = e.target.files?.[0];
    e.target.value = "";
    if (datei) importiere(datei);
  };

  return (
    <>
      <input ref={eingabe} type="file" accept=".md" hidden onChange={auswahl} />
      <button
        type="button"
        className="knopf-symbol gross"
        onClick={() => eingabe.current?.click()}
        disabled={deaktiviert || beschaeftigt}
        title="Agent importieren (.agent.md aus Eclipse, VS Code oder dieser App)"
      >
        <Zeichen name="hochladen" groesse={16} />
      </button>
    </>
  );
}
