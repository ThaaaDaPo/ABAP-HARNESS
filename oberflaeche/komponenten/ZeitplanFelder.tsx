// Zeitplan eingeben: zur Uhrzeit an Wochentagen oder alle N Minuten – für geplante Aufgaben auch einmalig
// zu Datum und Uhrzeit. Benutzen der Start-Baustein im Workflow-Builder und die Seite „Geplante Aufgaben“.
import type { GeplanterZeitplan } from "../../gemeinsam/geplant.ts";

const wochentage = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

/** Morgen um 8 Uhr, als Wert für ein datetime-local-Feld (Ortszeit) */
export function morgenAcht(): string {
  const tag = new Date();
  tag.setDate(tag.getDate() + 1);
  const zwei = (n: number) => String(n).padStart(2, "0");
  return `${tag.getFullYear()}-${zwei(tag.getMonth() + 1)}-${zwei(tag.getDate())}T08:00`;
}

const vorlagen: Record<GeplanterZeitplan["art"], () => GeplanterZeitplan> = {
  einmalig: () => ({ art: "einmalig", zeitpunkt: morgenAcht() }),
  uhrzeit: () => ({ art: "uhrzeit", uhrzeit: "08:00", wochentage: [1, 2, 3, 4, 5] }),
  intervall: () => ({ art: "intervall", minuten: 60 }),
};

interface Eigenschaften {
  plan: GeplanterZeitplan;
  setze: (plan: GeplanterZeitplan) => void;
  /** „einmalig“ anbieten (nur geplante Aufgaben) */
  einmalig?: boolean;
  klasse?: string;
}

export function ZeitplanFelder({ plan, setze, einmalig = false, klasse = "zeitplan" }: Eigenschaften) {
  return (
    <div className={klasse}>
      <select value={plan.art} onChange={(e) => setze(vorlagen[e.target.value as GeplanterZeitplan["art"]]())} aria-label="Art des Zeitplans">
        {einmalig && <option value="einmalig">einmalig</option>}
        <option value="uhrzeit">zur Uhrzeit</option>
        <option value="intervall">alle N Minuten</option>
      </select>
      {plan.art === "einmalig" && <input type="datetime-local" value={plan.zeitpunkt} onChange={(e) => setze({ ...plan, zeitpunkt: e.target.value })} />}
      {plan.art === "uhrzeit" && (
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
      )}
      {plan.art === "intervall" && (
        <input type="number" min={1} value={plan.minuten} onChange={(e) => setze({ ...plan, minuten: Math.max(1, Math.round(Number(e.target.value))) })} />
      )}
    </div>
  );
}
