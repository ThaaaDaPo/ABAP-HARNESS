// Ein MCP-Server als Werkzeug des Agenten: rechts die Regel für alle Tools, aufgeklappt jedes Tool mit eigener
// Regel. Regeln wirken sofort (useAgentRegeln), auch bevor das Formular gespeichert ist.
import type { ServerRegeln, ToolRegel } from "../../../gemeinsam/typen.ts";
import { RegelWahl } from "./RegelWahl.tsx";
import { Zuordnung } from "./Zuordnung.tsx";

interface Eigenschaften {
  name: string;
  /** Regeln des Servers für diesen Agenten; null, solange nicht geladen */
  regeln: ServerRegeln | null;
  setzeRegel: (tool: string, regel: ToolRegel | "standard") => void;
  beschaeftigt: boolean;
  entfernen: () => void;
  fehlt?: string;
}

export function ServerZeile({ name, regeln, setzeRegel, beschaeftigt, entfernen, fehlt }: Eigenschaften) {
  const tools = regeln?.tools ?? [];
  const eigene = regeln ? Object.keys(regeln.regeln).length : 0;
  return (
    <Zuordnung
      zeichen="server"
      name={name}
      beschreibung={regeln ? `${tools.length} Tools${eigene > 0 ? ` · ${eigene} mit eigener Regel` : ""}` : undefined}
      fehlt={fehlt}
      entfernen={entfernen}
      rechts={
        regeln && (
          <RegelWahl
            wert={regeln.standardRegel}
            aendere={(regel) => setzeRegel("*", regel)}
            deaktiviert={beschaeftigt}
            titel="Regel für alle Tools ohne eigene Regel – auch für neue"
          />
        )
      }
      details={
        regeln && (
          <div className="tool-liste">
            {tools.length === 0 && <p className="leer">Noch keine Tools ausgelesen.</p>}
            {tools.map((tool) => (
              <div key={tool.name} className="tool-zeile">
                <span className="tool-text">
                  <span className="tool-name">
                    {tool.name}
                    {tool.nurLesend && <span className="marke ok">lesend</span>}
                  </span>
                  {tool.beschreibung && (
                    <span className="tool-beschreibung" title={tool.beschreibung}>
                      {tool.beschreibung}
                    </span>
                  )}
                </span>
                <RegelWahl
                  wert={regeln.regeln[tool.name] ?? "standard"}
                  standard={regeln.standardRegel}
                  aendere={(regel) => setzeRegel(tool.name, regel)}
                  deaktiviert={beschaeftigt}
                />
              </div>
            ))}
          </div>
        )
      }
    />
  );
}
