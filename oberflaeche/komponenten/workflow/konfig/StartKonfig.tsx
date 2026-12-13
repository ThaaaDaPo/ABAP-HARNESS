// Start: wie der Workflow ausgelöst wird – mehrere Wege gleichzeitig. Keine Verarbeitung.
import type { KnotenVon, StartKonfiguration, Zeitplan } from "../../../../gemeinsam/workflow/typen.ts";
import { ZeitplanFelder } from "../../ZeitplanFelder.tsx";

export function StartKonfig({ knoten, setze }: { knoten: KnotenVon<"start">; setze: (k: StartKonfiguration) => void }) {
  const c = knoten.konfiguration;
  const aendere = (neu: Partial<StartKonfiguration>) => setze({ ...c, ...neu });
  return (
    <fieldset className="feld">
      <legend className="feld-titel">Auslöser</legend>
      <label className="haken-zeile">
        <input type="checkbox" checked={c.manuell} onChange={(e) => aendere({ manuell: e.target.checked })} /> Manuell (Knopf „Ausführen“)
      </label>
      <label className="haken-zeile">
        <input type="checkbox" checked={c.durchAgent} onChange={(e) => aendere({ durchAgent: e.target.checked })} /> Durch einen Agenten
        <span className="hinweis"> – auf der Agenten-Seite zuordnen; Tool workflow_starten</span>
      </label>
      <label className="haken-zeile">
        <input type="checkbox" checked={c.zeitplan !== null} onChange={(e) => aendere({ zeitplan: e.target.checked ? { art: "uhrzeit", uhrzeit: "08:00", wochentage: [1, 2, 3, 4, 5] } : null })} />{" "}
        Zeitgesteuert
      </label>
      {/* Ohne „einmalig“ kommen nur Zeitpläne zurück, die Workflows kennen */}
      {c.zeitplan && <ZeitplanFelder plan={c.zeitplan} setze={(zeitplan) => aendere({ zeitplan: zeitplan as Zeitplan })} />}
      {c.zeitplan && <span className="hinweis">Nur solange die App läuft. Verpasste Zeitpunkte werden nicht nachgeholt. Eingaben bekommen ihren Standardwert.</span>}
    </fieldset>
  );
}
