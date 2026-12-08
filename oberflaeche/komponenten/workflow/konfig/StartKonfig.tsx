// Start: wie der Workflow ausgelöst wird – mehrere Wege gleichzeitig. Keine Verarbeitung.
import type { KnotenVon, StartKonfiguration, Zeitplan } from "../../../../gemeinsam/workflow/typen.ts";

const wochentage = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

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
      {c.zeitplan && <ZeitplanFelder plan={c.zeitplan} setze={(zeitplan) => aendere({ zeitplan })} />}
      {c.zeitplan && <span className="hinweis">Nur solange die App läuft. Verpasste Zeitpunkte werden nicht nachgeholt. Eingaben bekommen ihren Standardwert.</span>}
    </fieldset>
  );
}

function ZeitplanFelder({ plan, setze }: { plan: Zeitplan; setze: (p: Zeitplan) => void }) {
  return (
    <div className="zeitplan">
      <select value={plan.art} onChange={(e) => setze(e.target.value === "intervall" ? { art: "intervall", minuten: 60 } : { art: "uhrzeit", uhrzeit: "08:00", wochentage: [1, 2, 3, 4, 5] })}>
        <option value="uhrzeit">zur Uhrzeit</option>
        <option value="intervall">alle N Minuten</option>
      </select>
      {plan.art === "uhrzeit" ? (
        <>
          <input type="time" value={plan.uhrzeit} onChange={(e) => setze({ ...plan, uhrzeit: e.target.value })} />
          {wochentage.map((tag, i) => (
            <label key={tag} className="haken">
              <input
                type="checkbox"
                checked={plan.wochentage.includes(i)}
                onChange={(e) => setze({ ...plan, wochentage: e.target.checked ? [...plan.wochentage, i].sort() : plan.wochentage.filter((t) => t !== i) })}
              />
              {tag}
            </label>
          ))}
        </>
      ) : (
        <input type="number" min={1} value={plan.minuten} onChange={(e) => setze({ ...plan, minuten: Math.max(1, Math.round(Number(e.target.value))) })} />
      )}
    </div>
  );
}
