// Ein MCP-Server auf der MCP-Seite: Kopf mit Name und Befehl bzw. Adresse, bei eingebauten die Einstellungen,
// darunter die Tools und die Agenten, die ihn benutzen. Die Regeln je Tool stehen auf der Seite Agenten.
import type { McpServer } from "../../../gemeinsam/typen.ts";
import { AdtEinstellungen } from "../AdtEinstellungen.tsx";
import { Bereich, Zuordnung } from "../agent/Zuordnung.tsx";
import { MehrMenue } from "../MehrMenue.tsx";
import { OutlookEinstellungen } from "../OutlookEinstellungen.tsx";
import { ToolText } from "./ToolText.tsx";

interface Eigenschaften {
  server: McpServer;
  beschaeftigt: boolean;
  liesTools: () => void;
  bearbeiteDatei: () => void;
}

export function ServerAnsicht({ server, beschaeftigt, liesTools, bearbeiteDatei }: Eigenschaften) {
  const adresse = server.art === "http" || server.art === "sse" ? `${server.art.toUpperCase()} ${server.url}` : `${server.befehl} ${server.argumente.join(" ")}`;
  const gelesen = server.toolsGelesenAm ? `Ausgelesen am ${new Date(server.toolsGelesenAm).toLocaleString("de-DE")}` : undefined;

  return (
    <>
      <header className="seiten-kopf">
        <div className="seiten-kopf-titel">
          <h2>{server.name}</h2>
          <span className="seiten-kopf-zeile" title={server.eingebaut ? undefined : adresse}>
            {server.eingebaut ? "Eingebaut" : <code>{adresse}</code>}
          </span>
        </div>
        {!server.eingebaut && (
          <MehrMenue
            eintraege={[
              { titel: "Tools neu auslesen", zeichen: "neuLaden", aktion: liesTools, deaktiviert: beschaeftigt },
              { titel: "In mcp.json bearbeiten", zeichen: "stift", aktion: bearbeiteDatei },
            ]}
          />
        )}
      </header>

      <div className="agent-inhalt">
        <div className="agent-spalte">
          {server.eingebaut && (
            <section className="agent-bereich">
              <header className="bereich-kopf">
                <h3>Verbindung</h3>
              </header>
              {server.schluessel === "outlook" ? <OutlookEinstellungen /> : <AdtEinstellungen />}
            </section>
          )}

          {server.leseFehler && <div className="fehlerleiste">Auslesen fehlgeschlagen: {server.leseFehler}</div>}

          <section className="agent-bereich">
            <header className="bereich-kopf" title={gelesen ? `${gelesen}. Für Agenten heißen sie ${server.schluessel}-…` : undefined}>
              <h3>Tools</h3>
              {server.tools.length > 0 && <span className="bereich-zahl">{server.tools.length}</span>}
            </header>
            <div className="zuordnungen">
              {server.tools.length === 0 ? (
                <p className="zuordnung-leer">{server.toolsGelesenAm ? "Keine Tools" : server.leseFehler ? "Keine Tools" : "Noch nicht ausgelesen"}</p>
              ) : (
                <div className="tool-liste im-kasten">
                  {server.tools.map((tool) => (
                    <div key={tool.name} className="tool-zeile">
                      <ToolText tool={tool} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <Bereich titel="Benutzt von" anzahl={server.agenten.length}>
            {server.agenten.map((name) => (
              <Zuordnung key={name} zeichen="agent" name={name} />
            ))}
            {server.agenten.length === 0 && (
              <p className="zuordnung-leer" title="Zuordnen auf der Seite Agenten">
                Kein Agent
              </p>
            )}
          </Bereich>
        </div>
      </div>
    </>
  );
}
