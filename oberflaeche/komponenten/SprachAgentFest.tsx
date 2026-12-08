// Agenten-Seite, Sprachassistent: was die App ihm fest mitgibt (E-112, E-118) – seine Werkzeuge, die Regeln
// hinter seinem Auftrag, was er mit der ersten Äußerung bekommt und wann die App ihm etwas meldet.
// Nichts davon soll verborgen sein; ändern lässt es sich hier nicht, nur ansehen.
import type { SprachAgentInfo } from "../../gemeinsam/typen.ts";

export function SprachAgentFest({ info }: { info: SprachAgentInfo | null }) {
  if (!info) return <div className="leer">Lädt, was der Sprachassistent fest dazubekommt …</div>;
  return (
    <div className="feld fest-eingebaut">
      <span className="feld-titel">Fest eingebaut</span>
      <span className="hinweis">
        Der Sprachassistent ist die Stimme eines Chats. Er bekommt keine MCP-Server, Skills oder Workflows, sondern genau diese Werkzeuge –
        agent_beauftragen nur, wenn unten unter „Darf beauftragen“ Agenten angehakt sind. Jeder Aufruf steht im Sprach-Panel des Chats, aufklappbar mit
        Argumenten und Ergebnis.
      </span>

      <table className="tabelle">
        <thead>
          <tr>
            <th>Werkzeug</th>
            <th>Beschreibung (so bekommt sie das Modell)</th>
          </tr>
        </thead>
        <tbody>
          {info.werkzeuge.map((w) => (
            <tr key={w.name}>
              <td className="tool-name">{w.name}</td>
              <td>
                {w.beschreibung}
                <details className="parameter">
                  <summary>Argumente</summary>
                  <pre>{JSON.stringify(w.parameter, null, 2)}</pre>
                </details>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <span className="feld-titel">Regeln hinter dem Auftrag</span>
      <span className="hinweis">Hängt die App immer hinter Auftrag und Instructions – „{"{agent}"}“ ist der Name des Agenten im jeweiligen Chat. Die letzte Regel (agent_beauftragen) nur, wenn er beauftragen darf.</span>
      <pre className="fest-text">{info.regeln}</pre>

      <span className="feld-titel">Mit der ersten Äußerung</span>
      <span className="hinweis">{info.ersteAeusserung} Im Sprach-Panel steht das als „Stand des Chats mitgeschickt“.</span>

      <span className="feld-titel">Meldungen der App</span>
      <span className="hinweis">Von sich aus schickt die App ihm eine „[Meldung der App]“, wenn …</span>
      <ul className="fest-liste">
        {info.meldungen.map((m) => (
          <li key={m}>{m}</li>
        ))}
      </ul>
    </div>
  );
}
