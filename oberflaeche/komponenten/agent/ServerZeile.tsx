// Ein MCP-Server als Werkzeug des Agenten: rechts die Regel für alle Tools, aufgeklappt jedes eingeschaltete Tool
// mit eigener Regel. Ausgeschaltete Tools (Regel „Verbieten“, Leiste rechts) stehen hier nicht. Regeln wirken
// sofort (useAgentRegeln), auch bevor das Formular gespeichert ist. Ebenso die eingebauten Werkzeuge (E-162).
import type { ServerRegeln, ToolRegel } from "../../../gemeinsam/typen.ts";
import type { ZeichenName } from "../Zeichen.tsx";
import { RegelWahl } from "./RegelWahl.tsx";
import { Zuordnung } from "./Zuordnung.tsx";

interface Eigenschaften {
  name: string;
  /** Regeln des Servers für diesen Agenten; null, solange nicht geladen */
  regeln: ServerRegeln | null;
  setzeRegel: (tool: string, regel: ToolRegel | "standard") => void;
  beschaeftigt: boolean;
  fehlt?: string;
  zeichen?: ZeichenName;
  titel?: string;
}

/** Ist das Tool eingeschaltet – gilt für es etwas anderes als „Verbieten“? */
export function toolAn(regeln: ServerRegeln, tool: string): boolean {
  return (regeln.regeln[tool] ?? regeln.standardRegel) !== "verbieten";
}

export function ServerZeile({ name, regeln, setzeRegel, beschaeftigt, fehlt, zeichen = "server", titel }: Eigenschaften) {
  const tools = regeln?.tools ?? [];
  const an = regeln ? tools.filter((t) => toolAn(regeln, t.name)) : [];
  const eigene = regeln ? an.filter((t) => regeln.regeln[t.name]).length : 0;
  const beschreibung = !regeln
    ? undefined
    : `${an.length === tools.length ? `${tools.length} Tools` : `${an.length} von ${tools.length} Tools`}${eigene > 0 ? ` · ${eigene} mit eigener Regel` : ""}`;
  return (
    <Zuordnung
      zeichen={zeichen}
      name={name}
      titel={titel}
      beschreibung={beschreibung}
      fehlt={fehlt}
      rechts={
        regeln && (
          <RegelWahl
            wert={regeln.standardRegel}
            aendere={(regel) => setzeRegel("*", regel)}
            deaktiviert={beschaeftigt}
            titel="Regel für alle Tools ohne eigene Regel – auch für neue"
            ohneVerbieten
          />
        )
      }
      details={
        regeln && (
          <div className="tool-liste">
            {tools.length === 0 && <p className="leer">Noch keine Tools ausgelesen.</p>}
            {tools.length > 0 && an.length === 0 && <p className="leer">Alle Tools ausgeschaltet.</p>}
            {an.map((tool) => (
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
                  ohneVerbieten
                />
              </div>
            ))}
          </div>
        )
      }
    />
  );
}
