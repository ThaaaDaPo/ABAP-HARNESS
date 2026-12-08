// Input: die Felder, die beim Start abgefragt werden – Texte, Zahlen, Ja/Nein, Auswahl, Dateien.
import type { EingabeArt, EingabeFeld, InputKonfiguration, KnotenVon } from "../../../../gemeinsam/workflow/typen.ts";

const arten: Record<EingabeArt, string> = {
  text: "Text (eine Zeile)",
  langtext: "Text (mehrzeilig)",
  zahl: "Zahl",
  ja_nein: "Ja/Nein",
  auswahl: "Auswahl",
  datei: "Datei",
};

/** Feldname aus der Bezeichnung: klein, ohne Umlaute und Leerzeichen */
const nameAus = (titel: string) =>
  titel
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "_$1") || "feld";

export function InputKonfig({ knoten, setze }: { knoten: KnotenVon<"input">; setze: (k: InputKonfiguration) => void }) {
  const felder = knoten.konfiguration.felder;
  const aendere = (i: number, neu: Partial<EingabeFeld>) => setze({ felder: felder.map((f, j) => (j === i ? { ...f, ...neu } : f)) });
  return (
    <fieldset className="feld">
      <legend className="feld-titel">Felder</legend>
      <span className="hinweis">Werden beim Start abgefragt und gehen automatisch an alle folgenden Agenten. Dateien: fast jede Art – Text und Quelltext, Word, Excel, PowerPoint (Text wird ausgelesen), keine PDFs, Bilder (gehen als Bild an die Agenten); bis 25 MB.</span>
      {felder.map((feld, i) => (
        <div key={i} className="schema-feld">
          <div className="zeile-klein">
            <input
              value={feld.titel}
              placeholder="Bezeichnung"
              onChange={(e) => aendere(i, { titel: e.target.value, ...(feld.name === nameAus(feld.titel) ? { name: nameAus(e.target.value) } : {}) })}
            />
            <select value={feld.art} onChange={(e) => aendere(i, { art: e.target.value as EingabeArt, standard: undefined, werte: e.target.value === "auswahl" ? (feld.werte ?? []) : undefined })}>
              {Object.entries(arten).map(([art, text]) => (
                <option key={art} value={art}>
                  {text}
                </option>
              ))}
            </select>
            <label className="haken">
              <input type="checkbox" checked={feld.pflicht} onChange={(e) => aendere(i, { pflicht: e.target.checked })} /> Pflicht
            </label>
            <button className="knopf-klein" title="Feld entfernen" onClick={() => setze({ felder: felder.filter((_, j) => j !== i) })}>
              ✕
            </button>
          </div>
          <div className="zeile-klein">
            <input className="code" value={feld.name} title="Name, unter dem der Wert weitergegeben wird" onChange={(e) => aendere(i, { name: e.target.value })} />
            <input value={feld.beschreibung ?? ""} placeholder="Hinweis zum Ausfüllen" onChange={(e) => aendere(i, { beschreibung: e.target.value || undefined })} />
          </div>
          {feld.art === "auswahl" && (
            <input placeholder="Werte, mit Komma getrennt" value={(feld.werte ?? []).join(", ")} onChange={(e) => aendere(i, { werte: e.target.value.split(",").map((w) => w.trim()).filter(Boolean) })} />
          )}
          {feld.art !== "datei" && (
            <div className="zeile-klein">
              <span className="hinweis">Standardwert:</span>
              {feld.art === "ja_nein" ? (
                <select value={feld.standard === undefined ? "" : String(feld.standard)} onChange={(e) => aendere(i, { standard: e.target.value === "" ? undefined : e.target.value === "true" })}>
                  <option value="">–</option>
                  <option value="true">ja</option>
                  <option value="false">nein</option>
                </select>
              ) : (
                <input
                  type={feld.art === "zahl" ? "number" : "text"}
                  value={feld.standard === undefined ? "" : String(feld.standard)}
                  onChange={(e) => aendere(i, { standard: e.target.value === "" ? undefined : feld.art === "zahl" ? Number(e.target.value) : e.target.value })}
                />
              )}
            </div>
          )}
        </div>
      ))}
      <button className="knopf-klein" onClick={() => setze({ felder: [...felder, { name: `feld${felder.length + 1}`, titel: `Feld ${felder.length + 1}`, art: "text", pflicht: true }] })}>
        + Feld
      </button>
    </fieldset>
  );
}
