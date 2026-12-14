// Welche Tools der Agent in den Läufen dieser Aufgabe bekommt. Abgewählte Tools gelten im Lauf wie „verbieten“:
// nicht angeboten und abgelehnt – z. B. damit ein Mail-Agent hier nur liest. Für die übrigen gelten seine Regeln
// (Freigabe usw.) unverändert. Gezeigt werden die MCP-Server des Agenten mit ihren Tools und seiner Regel je Tool –
// der für geplante Aufgaben und Workflows (E-168).
import { useEffect, useState } from "react";
import { geltendeRegel } from "../../../gemeinsam/regeln.ts";
import { skriptServer } from "../../../gemeinsam/skills.ts";
import type { Agent, ServerRegeln } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";
import { regelTexte } from "../agent/regeln.ts";

interface Eigenschaften {
  agent: Agent | undefined;
  /** "server/tool" */
  gesperrt: string[];
  setze: (gesperrt: string[]) => void;
}

export function ToolSperre({ agent, gesperrt, setze }: Eigenschaften) {
  const [server, setServer] = useState<ServerRegeln[] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  // Aufgeklappt, wenn schon etwas gesperrt ist – danach bestimmt David (sonst klappte es beim letzten Haken zu)
  const [offen] = useState(gesperrt.length > 0);

  useEffect(() => {
    setServer(null);
    setFehler(null);
    if (!agent) return;
    api
      .holeRegelnDesAgenten(agent.id)
      .then((alle) => setServer(alle.filter((s) => agent.mcpServer.includes(s.schluessel) && s.schluessel !== skriptServer)))
      .catch((e: Error) => setFehler(e.message));
  }, [agent]);

  const schluessel = (s: ServerRegeln, tool: string) => `${s.schluessel}/${tool}`;
  const regelVon = (s: ServerRegeln, tool: string) => geltendeRegel(s, tool, "hintergrund");

  function schalte(eintrag: string, erlaubt: boolean) {
    setze(erlaubt ? gesperrt.filter((g) => g !== eintrag) : [...gesperrt, eintrag]);
  }

  /** Alle Tools eines Servers erlauben – oder nur die, die laut Server nichts ändern */
  function setzeServer(s: ServerRegeln, nurLesende: boolean) {
    const andere = gesperrt.filter((g) => !g.startsWith(`${s.schluessel}/`));
    const weg = nurLesende ? s.tools.filter((t) => !t.nurLesend).map((t) => schluessel(s, t.name)) : [];
    setze([...andere, ...weg]);
  }

  const anzahlGesperrt = gesperrt.length;

  return (
    <details className="feld geplant-tools" open={offen}>
      <summary className="feld-titel" title="Abgewählte Tools bekommt der Agent in den Läufen dieser Aufgabe nicht – z. B. damit ein Mail-Agent hier nur liest. Für die übrigen gelten seine Regeln.">
        Tools {anzahlGesperrt > 0 ? <span className="status-marke wartet">{anzahlGesperrt} gesperrt</span> : <span className="leise-text">alle des Agenten</span>}
      </summary>
      {fehler && <div className="fehler-klein">{fehler}</div>}
      {server && server.length === 0 && <p className="leise-text">Keine Werkzeuge</p>}
      {server?.map((s) => (
        <div key={s.schluessel} className="geplant-tools-server">
          <div className="geplant-tools-kopf">
            <strong>{s.name}</strong>
            <span className="leiste-luecke" />
            {s.tools.length > 0 && (
              <>
                <button type="button" className="knopf-klein" onClick={() => setzeServer(s, false)}>
                  Alle
                </button>
                <button type="button" className="knopf-klein" onClick={() => setzeServer(s, true)} title="Nur Tools, die laut Server nichts ändern (readOnlyHint)">
                  Nur lesende
                </button>
              </>
            )}
          </div>
          {s.tools.length === 0 && (
            <p className="leise-text" title="Sperren geht, sobald der Server einmal gelaufen ist">
              Noch keine Tools ausgelesen
            </p>
          )}
          {s.tools.map((t) => {
            const eintrag = schluessel(s, t.name);
            const regel = regelVon(s, t.name);
            const beimAgentenVerboten = regel === "verbieten";
            return (
              <label key={t.name} className="haken-zeile geplant-tool" title={t.beschreibung}>
                <input
                  type="checkbox"
                  checked={!beimAgentenVerboten && !gesperrt.includes(eintrag)}
                  disabled={beimAgentenVerboten}
                  onChange={(e) => schalte(eintrag, e.target.checked)}
                />
                <code>{t.name}</code>
                {t.nurLesend && <span className="status-marke">liest nur</span>}
                <span className="leise-text">{beimAgentenVerboten ? "beim Agenten verboten" : regelTexte[regel]}</span>
              </label>
            );
          })}
        </div>
      ))}
    </details>
  );
}
