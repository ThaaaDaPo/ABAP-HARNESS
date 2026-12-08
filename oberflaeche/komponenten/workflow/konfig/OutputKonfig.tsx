// Output: welches Ergebnis wie gezeigt wird – Text (Markdown), Tabelle oder Datei.
import { ergebnisQuellen, schemaVonQuelle } from "../../../../gemeinsam/workflow/bausteine.ts";
import type { Darstellung, KnotenVon, OutputKonfiguration } from "../../../../gemeinsam/workflow/typen.ts";
import { useBuilder } from "../BuilderKontext.tsx";

const darstellungen: Record<Darstellung, string> = {
  markdown: "Text (Markdown)",
  tabelle: "Tabelle",
  datei: "Datei zum Herunterladen",
};

export function OutputKonfig({ knoten, setze }: { knoten: KnotenVon<"output">; setze: (k: OutputKonfiguration) => void }) {
  const { definition } = useBuilder();
  const c = knoten.konfiguration;
  const aendere = (neu: Partial<OutputKonfiguration>) => setze({ ...c, ...neu });
  const quellen = ergebnisQuellen(definition, knoten.id);
  const ganz = c.quelle ? schemaVonQuelle(definition, c.quelle, "") : null;
  const felder = ganz?.typ === "objekt" ? (ganz.felder ?? []) : [];
  const wert = c.quelle ? schemaVonQuelle(definition, c.quelle, c.feld) : null;
  const zeilenSchema = wert?.typ === "liste" ? wert.element : wert;
  const spalten = zeilenSchema?.typ === "objekt" ? (zeilenSchema.felder ?? []).map((f) => f.name) : [];
  return (
    <>
      <label>
        Ergebnis von
        <select value={c.quelle} onChange={(e) => aendere({ quelle: e.target.value, feld: "", spalten: [] })}>
          <option value="">– bitte wählen –</option>
          {quellen.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </label>
      {felder.length > 0 && (
        <label>
          Teil des Ergebnisses
          <select value={c.feld} onChange={(e) => aendere({ feld: e.target.value, spalten: [] })}>
            <option value="">alles</option>
            {felder.map((f) => (
              <option key={f.name} value={f.name}>
                {f.titel || f.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Darstellung
        <select value={c.darstellung} onChange={(e) => aendere({ darstellung: e.target.value as Darstellung })}>
          {Object.entries(darstellungen).map(([d, text]) => (
            <option key={d} value={d}>
              {text}
            </option>
          ))}
        </select>
      </label>
      {(c.darstellung === "tabelle" || (c.darstellung === "datei" && c.dateiformat === "csv")) && spalten.length > 0 && (
        <fieldset className="feld">
          <legend className="feld-titel">Spalten</legend>
          {spalten.map((s) => (
            <label key={s} className="haken-zeile">
              <input
                type="checkbox"
                checked={c.spalten.length === 0 || c.spalten.includes(s)}
                onChange={(e) => {
                  const bisher = c.spalten.length === 0 ? spalten : c.spalten;
                  aendere({ spalten: e.target.checked ? spalten.filter((x) => bisher.includes(x) || x === s) : bisher.filter((x) => x !== s) });
                }}
              />{" "}
              {s}
            </label>
          ))}
          <span className="hinweis">Nichts abgewählt = alle Spalten, auch „fehler“ bei Stapeln.</span>
        </fieldset>
      )}
      {c.darstellung === "datei" && (
        <div className="zeile-klein">
          <label>
            Dateiname
            <input value={c.dateiname} onChange={(e) => aendere({ dateiname: e.target.value })} />
          </label>
          <label>
            Format
            <select value={c.dateiformat} onChange={(e) => aendere({ dateiformat: e.target.value as OutputKonfiguration["dateiformat"] })}>
              <option value="md">Markdown (.md)</option>
              <option value="csv">CSV für Excel (.csv)</option>
              <option value="json">JSON (.json)</option>
            </select>
          </label>
        </div>
      )}
      <span className="hinweis">Text wird als Markdown dargestellt; Listen von Feldern werden Tabellen. Kein HTML, kein Code.</span>
    </>
  );
}
