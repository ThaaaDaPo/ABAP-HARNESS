// Agenten-Seite, Sprachassistent: was die App ihm fest mitgibt (E-112, E-114, E-118) – seine Werkzeuge, die
// Regeln hinter seinem Auftrag, was er mit der ersten Äußerung bekommt und wann die App ihm etwas meldet.
// Nichts davon ist verborgen: jede Zeile lässt sich aufklappen. Ändern lässt es sich hier nicht.
import type { SprachAgentInfo } from "../../../gemeinsam/typen.ts";
import { Bereich, Zuordnung } from "./Zuordnung.tsx";

const fest = <span className="marke">fest</span>;

export function SprachWerkzeuge({ info, darfBeauftragen }: { info: SprachAgentInfo | null; darfBeauftragen: boolean }) {
  if (!info) return null;
  return (
    <Bereich titel="Werkzeuge" anzahl={info.werkzeuge.length}>
      {info.werkzeuge.map((w) => (
        <Zuordnung
          key={w.name}
          zeichen="werkzeug"
          name={w.name}
          marke={fest}
          beschreibung={w.name === "agent_beauftragen" && !darfBeauftragen ? "nur mit Agenten unter „Darf beauftragen“" : w.beschreibung}
          details={
            <>
              <p className="details-text">{w.beschreibung}</p>
              <pre className="fest-text">{JSON.stringify(w.parameter, null, 2)}</pre>
            </>
          }
        />
      ))}
    </Bereich>
  );
}

export function SprachFest({ info }: { info: SprachAgentInfo | null }) {
  if (!info) return null;
  return (
    <Bereich titel="Fest eingebaut" anzahl={3}>
      <Zuordnung
        zeichen="schild"
        name="Regeln hinter dem Auftrag"
        beschreibung="„{agent}“ = Agent des Chats"
        details={<pre className="fest-text">{info.regeln}</pre>}
      />
      <Zuordnung zeichen="chat" name="Mit der ersten Äußerung" beschreibung={info.ersteAeusserung} details={<p className="details-text">{info.ersteAeusserung}</p>} />
      <Zuordnung
        zeichen="info"
        name="Meldungen der App"
        beschreibung={`${info.meldungen.length} Anlässe`}
        details={
          <ul className="fest-liste">
            {info.meldungen.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        }
      />
    </Bereich>
  );
}
