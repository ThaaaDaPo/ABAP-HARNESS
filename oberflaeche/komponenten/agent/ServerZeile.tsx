// Ein MCP-Server als Werkzeug des Agenten: rechts die Regeln für alle Tools (Chat | Aufgabe/Workflow),
// aufgeklappt jedes eingeschaltete Tool mit eigenen Regeln. Ausgeschaltete Tools (Regel „Verbieten“, Leiste
// rechts) stehen hier nicht. Regeln wirken sofort (useAgentRegeln), auch bevor das Formular gespeichert ist.
// Ebenso die eingebauten Werkzeuge (E-162).
import { chatRegel, hintergrundVorgabe } from "../../../gemeinsam/regeln.ts";
import type { ServerRegeln, ToolRegel, Umgebung } from "../../../gemeinsam/typen.ts";
import { ToolText } from "../mcp/ToolText.tsx";
import type { ZeichenName } from "../Zeichen.tsx";
import { RegelPaar, umgebungTitel } from "./RegelPaar.tsx";
import { RegelWahl, standardText } from "./RegelWahl.tsx";
import { Zuordnung } from "./Zuordnung.tsx";

export type SetzeRegel = (tool: string, regel: ToolRegel | "standard", umgebung: Umgebung) => void;

interface Eigenschaften {
  name: string;
  /** Regeln des Servers für diesen Agenten; null, solange nicht geladen */
  regeln: ServerRegeln | null;
  setzeRegel: SetzeRegel;
  beschaeftigt: boolean;
  fehlt?: string;
  zeichen?: ZeichenName;
  titel?: string;
}

/** Ist das Tool eingeschaltet – gilt für es im Chat etwas anderes als „Verbieten“? */
export function toolAn(regeln: ServerRegeln, tool: string): boolean {
  return chatRegel(regeln, tool) !== "verbieten";
}

/** Die beiden Regeln für alle Tools eines Servers (tool "*") */
export function ServerRegelPaar({ regeln, setzeRegel, beschaeftigt, ohnePfeil }: { regeln: ServerRegeln; setzeRegel: SetzeRegel; beschaeftigt: boolean; ohnePfeil?: boolean }) {
  return (
    <RegelPaar
      ohnePfeil={ohnePfeil}
      chat={
        <RegelWahl
          wert={regeln.standardRegel}
          aendere={(regel) => setzeRegel("*", regel, "chat")}
          deaktiviert={beschaeftigt}
          titel={`${umgebungTitel.chat}. Gilt für alle Tools ohne eigene Regel, auch für neue.`}
          ohneVerbieten
        />
      }
      hintergrund={
        <RegelWahl
          wert={regeln.hintergrund.standardRegel ?? "standard"}
          standard="Wie im Chat"
          aendere={(regel) => setzeRegel("*", regel, "hintergrund")}
          deaktiviert={beschaeftigt}
          titel={`${umgebungTitel.hintergrund} Gilt für alle Tools ohne eigene Regel.`}
          ohneVerbieten
        />
      }
    />
  );
}

export function ServerZeile({ name, regeln, setzeRegel, beschaeftigt, fehlt, zeichen = "server", titel }: Eigenschaften) {
  const tools = regeln?.tools ?? [];
  const an = regeln ? tools.filter((t) => toolAn(regeln, t.name)) : [];
  const eigene = regeln ? an.filter((t) => regeln.regeln[t.name] || regeln.hintergrund.regeln[t.name]).length : 0;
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
      rechts={regeln && <ServerRegelPaar regeln={regeln} setzeRegel={setzeRegel} beschaeftigt={beschaeftigt} />}
      details={
        regeln && (
          <div className="tool-liste regel-tools">
            {tools.length === 0 && <p className="leer">Noch keine Tools ausgelesen.</p>}
            {tools.length > 0 && an.length === 0 && <p className="leer">Alle Tools ausgeschaltet.</p>}
            {an.map((tool) => (
              <div key={tool.name} className="tool-zeile">
                <ToolText tool={tool} />
                <RegelPaar
                  chat={
                    <RegelWahl
                      wert={regeln.regeln[tool.name] ?? "standard"}
                      standard={standardText(regeln.standardRegel)}
                      aendere={(regel) => setzeRegel(tool.name, regel, "chat")}
                      deaktiviert={beschaeftigt}
                      ohneVerbieten
                    />
                  }
                  hintergrund={
                    <RegelWahl
                      wert={regeln.hintergrund.regeln[tool.name] ?? "standard"}
                      standard={standardText(hintergrundVorgabe(regeln, tool.name))}
                      aendere={(regel) => setzeRegel(tool.name, regel, "hintergrund")}
                      deaktiviert={beschaeftigt}
                      ohneVerbieten
                    />
                  }
                />
              </div>
            ))}
          </div>
        )
      }
    />
  );
}
