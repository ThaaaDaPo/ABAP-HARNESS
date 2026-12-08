// Eingaben vor dem manuellen Start – Felder des Input-Bausteins, vorbelegt mit den Standardwerten.
// Dateien werden im Browser als Text gelesen und so mitgeschickt. Dazu der Haken „Probelauf“.
import { useState } from "react";
import { eingabeFelder } from "../../../gemeinsam/workflow/pruefen.ts";
import type { EingabeFeld, WorkflowDefinition } from "../../../gemeinsam/workflow/typen.ts";
import { alsBase64, groessenText, istPdf, maxDateiBytes, pdfMeldung } from "../../dateien-lesen.ts";

interface Eigenschaften {
  definition: WorkflowDefinition;
  /** Vorwahl für den Haken „Probelauf“ */
  probelauf: boolean;
  starte: (eingaben: Record<string, unknown>, probelauf: boolean) => void;
  schliesse: () => void;
  beschaeftigt: boolean;
}

export function StartFormular({ definition, probelauf: vorwahl, starte, schliesse, beschaeftigt }: Eigenschaften) {
  const felder = eingabeFelder(definition);
  const [werte, setWerte] = useState<Record<string, unknown>>(() => Object.fromEntries(felder.map((f) => [f.name, f.standard])));
  const [probelauf, setProbelauf] = useState(vorwahl);
  const [fehler, setFehler] = useState<string | null>(null);
  return (
    <div className="start-formular formular">
      <strong>{felder.length > 0 ? "Eingaben für den Start" : "Start"}</strong>
      {felder.map((f) => (
        <div key={f.name} className="paar">
          <span className="feld-name">
            {f.titel || f.name}
            {f.pflicht && <span className="pflicht">*</span>}
          </span>
          {f.beschreibung && <span className="hinweis">{f.beschreibung}</span>}
          <Eingabe feld={f} wert={werte[f.name]} setze={(w) => setWerte({ ...werte, [f.name]: w })} meldeFehler={setFehler} />
        </div>
      ))}
      <label className="haken">
        <input type="checkbox" checked={probelauf} onChange={(e) => setProbelauf(e.target.checked)} />
        Probelauf
        <span className="hinweis">
          Jedes Tool, das etwas verändern kann, braucht in diesem Lauf deine Freigabe – auch wo sonst „Erlauben“ gilt. Nur Tools, die laut Server
          nur lesen, laufen ohne Rückfrage.
        </span>
      </label>
      {fehler && <span className="fehler-text">{fehler}</span>}
      <div className="knopfreihe">
        <button
          className="knopf haupt"
          disabled={beschaeftigt}
          onClick={() => starte(Object.fromEntries(Object.entries(werte).filter(([, w]) => w !== undefined && w !== "")), probelauf)}
        >
          {probelauf ? "Probelauf starten" : "Starten"}
        </button>
        <button className="knopf" onClick={schliesse}>
          Abbrechen
        </button>
      </div>
    </div>
  );
}

function Eingabe({ feld, wert, setze, meldeFehler }: { feld: EingabeFeld; wert: unknown; setze: (w: unknown) => void; meldeFehler: (t: string | null) => void }) {
  switch (feld.art) {
    case "langtext":
      return <textarea rows={4} value={String(wert ?? "")} onChange={(e) => setze(e.target.value)} />;
    case "zahl":
      return <input type="number" value={wert === undefined ? "" : String(wert)} onChange={(e) => setze(e.target.value)} />;
    case "ja_nein":
      return (
        <select value={wert === undefined ? "" : String(wert)} onChange={(e) => setze(e.target.value === "" ? undefined : e.target.value === "true")}>
          <option value="">–</option>
          <option value="true">ja</option>
          <option value="false">nein</option>
        </select>
      );
    case "auswahl":
      return (
        <select value={String(wert ?? "")} onChange={(e) => setze(e.target.value || undefined)}>
          <option value="">–</option>
          {(feld.werte ?? []).map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
      );
    case "datei": {
      // Fast jede Art geht: Text, Word, Excel, PowerPoint, Bilder … (keine PDFs, E-103). Der Server liest den Text aus.
      const datei = wert as { dateiname: string; base64: string; groesse: number } | undefined;
      return (
        <div className="zeile-klein">
          <input
            type="file"
            onChange={async (e) => {
              const gewaehlt = e.target.files?.[0];
              if (!gewaehlt) return setze(undefined);
              if (istPdf(gewaehlt)) {
                meldeFehler(`${gewaehlt.name}: ${pdfMeldung}`);
                return setze(undefined);
              }
              if (gewaehlt.size > maxDateiBytes) {
                meldeFehler(`${gewaehlt.name} ist zu groß (höchstens 25 MB).`);
                return setze(undefined);
              }
              meldeFehler(null);
              const { base64 } = await alsBase64(gewaehlt);
              setze({ dateiname: gewaehlt.name, base64, groesse: gewaehlt.size });
            }}
          />
          {datei && <span className="hinweis">{groessenText(datei.groesse)}</span>}
        </div>
      );
    }
    default:
      return <input value={String(wert ?? "")} onChange={(e) => setze(e.target.value)} />;
  }
}
