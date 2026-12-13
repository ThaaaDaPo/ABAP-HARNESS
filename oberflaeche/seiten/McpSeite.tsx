// MCP-Server-Seite: links die Datei mcp.json und alle Server, rechts der Editor für die Datei bzw. der
// gewählte Server mit seinen Tools. Eigene Server stehen nur in mcp.json (Format wie bei GitHub Copilot
// in Eclipse oder VS Code); die eingebauten (ADT, Outlook) haben je ein eigenes Formular.
// Welcher Agent welchen Server benutzen darf und mit welchen Regeln, steht auf der Agenten-Seite.
import { useEffect, useState } from "react";
import type { McpServer, McpUebersicht } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { AdtEinstellungen } from "../komponenten/AdtEinstellungen.tsx";
import { OutlookEinstellungen } from "../komponenten/OutlookEinstellungen.tsx";

/** Links gewählt: die Datei oder ein Server (Schlüssel) */
const dateiAuswahl = "__datei__";

const beispiel = `{
  "servers": {
    "jira": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "mein-jira-mcp", "--ordner", "{workspace}"],
      "env": { "JIRA_TOKEN": "…" }
    },
    "github": {
      "type": "http",
      "url": "https://api.githubcopilot.com/mcp/",
      "headers": { "Authorization": "Bearer …" }
    }
  }
}`;

export function McpSeite() {
  const [uebersicht, setUebersicht] = useState<McpUebersicht | null>(null);
  const [gewaehlt, setGewaehlt] = useState<string>(dateiAuswahl);
  /** Text im Editor; null = unverändert gegenüber der Datei */
  const [entwurf, setEntwurf] = useState<string | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    api
      .holeMcpUebersicht()
      .then(setUebersicht)
      .catch((e) => setFehler(e.message));
  }, []);

  /** Führt eine Änderung aus; der Server antwortet mit dem aktuellen Stand. */
  async function aendere(aktion: () => Promise<McpUebersicht>, danach?: () => void) {
    setBeschaeftigt(true);
    setFehler(null);
    try {
      setUebersicht(await aktion());
      danach?.();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  if (!uebersicht) return <div className="leer mitte">{fehler ?? "Lade …"}</div>;

  const text = entwurf ?? uebersicht.text;
  const aktuell = uebersicht.server.find((s) => s.schluessel === gewaehlt) ?? null;

  return (
    <div className="zweispaltig">
      <aside className="seiten-liste">
        <button
          className={gewaehlt === dateiAuswahl ? "listen-eintrag aktiv" : "listen-eintrag"}
          onClick={() => {
            setGewaehlt(dateiAuswahl);
            setFehler(null);
          }}
        >
          <span className="chat-titel">mcp.json bearbeiten</span>
          {uebersicht.meldungen.length > 0 && <span className="fehler-punkt" title="Die Datei hat Fehler" />}
        </button>
        {uebersicht.server.map((s) => (
          <button
            key={s.schluessel}
            className={s.schluessel === gewaehlt ? "listen-eintrag aktiv" : "listen-eintrag"}
            onClick={() => {
              setGewaehlt(s.schluessel);
              setFehler(null);
            }}
          >
            <span className="chat-titel">{s.name}</span>
            {s.eingebaut && <span className="status-marke">eingebaut</span>}
            {s.leseFehler && <span className="fehler-punkt" title="Fehler beim Auslesen" />}
          </button>
        ))}
      </aside>

      <section className="detail">
        {fehler && <div className="fehlerleiste mehrzeilig">{fehler}</div>}
        {beschaeftigt && <div className="denkt">Einen Moment … (neue und geänderte Server werden gestartet und ausgelesen)</div>}

        {gewaehlt === dateiAuswahl && (
          <>
            <div className="server-kopf">
              <h2>mcp.json</h2>
              <div className="knopfreihe">
                <button className="knopf haupt" onClick={() => aendere(() => api.speichereMcpDatei(text), () => setEntwurf(null))} disabled={beschaeftigt || entwurf === null}>
                  Speichern
                </button>
                {entwurf !== null && (
                  <button className="knopf" onClick={() => setEntwurf(null)} disabled={beschaeftigt}>
                    Verwerfen
                  </button>
                )}
                <button
                  className="knopf"
                  onClick={() => aendere(api.leseMcpDateiNeu, () => setEntwurf(null))}
                  disabled={beschaeftigt}
                  title="Die Datei wurde außerhalb der App geändert? Hier neu einlesen."
                >
                  Neu einlesen
                </button>
              </div>
            </div>
            <p className="hinweis">
              Datei <code>{uebersicht.datei}</code>. Format wie bei GitHub Copilot in Eclipse oder VS Code: je Server ein Eintrag unter{" "}
              <code>"servers"</code> (oder <code>"mcpServers"</code>) – mit <code>command</code>, <code>args</code>, <code>env</code>,{" "}
              <code>cwd</code> zum Starten oder <code>url</code> und <code>headers</code> (Typ <code>http</code> bzw. <code>sse</code>) für
              einen laufenden Server. Der Name ist zugleich der Schlüssel in den Tool-Namen: nur Kleinbuchstaben, Ziffern und{" "}
              <code>_</code>, kein Bindestrich. <code>{"{workspace}"}</code> in <code>args</code>, <code>env</code> oder <code>cwd</code>{" "}
              wird durch den Arbeitsordner der Aufgabe ersetzt; ohne <code>cwd</code> startet der Server im Projektordner der App.
              Nicht unterstützt: <code>inputs</code> und <code>{"${input:…}"}</code>.
            </p>

            {uebersicht.meldungen.length > 0 && (
              <div className="fehlerleiste mehrzeilig">
                Diese Einträge benutzt die App nicht:{"\n"}
                {uebersicht.meldungen.join("\n")}
              </div>
            )}

            <textarea className="editor" value={text} onChange={(e) => setEntwurf(e.target.value)} spellCheck={false} placeholder={beispiel} />
            <p className="hinweis">
              Nach dem Speichern liest die App die Tools neuer und geänderter Server aus; offene Chats bekommen die Server ab der nächsten
              Nachricht. Benutzen darf ein Agent einen Server erst, wenn er ihn auf der Seite Agenten angehakt hat.
            </p>
            {!text.trim() && (
              <>
                <p className="hinweis">Beispiel:</p>
                <pre className="frontmatter">{beispiel}</pre>
              </>
            )}
          </>
        )}

        {gewaehlt !== dateiAuswahl && !aktuell && <div className="leer mitte">Diesen Server gibt es nicht mehr.</div>}

        {aktuell && <ServerAnsicht server={aktuell} beschaeftigt={beschaeftigt} liesTools={() => aendere(() => api.leseMcpTools(aktuell.schluessel))} />}
      </section>
    </div>
  );
}

function ServerAnsicht({ server, beschaeftigt, liesTools }: { server: McpServer; beschaeftigt: boolean; liesTools: () => void }) {
  return (
    <>
      <h2>{server.name}</h2>
      {/* Die eingebauten Server startet die App selbst; eingestellt werden sie im eigenen Formular. */}
      {server.eingebaut ? (
        server.schluessel === "outlook" ? <OutlookEinstellungen /> : <AdtEinstellungen />
      ) : (
        <div className="server-kopf">
          <code>
            {server.art === "http" || server.art === "sse" ? `${server.art.toUpperCase()} ${server.url}` : `${server.befehl} ${server.argumente.join(" ")}`}
          </code>
          <div className="knopfreihe">
            <button className="knopf" onClick={liesTools} disabled={beschaeftigt}>
              Tools neu auslesen
            </button>
          </div>
        </div>
      )}
      {!server.eingebaut && <p className="hinweis">Eingetragen in mcp.json – ändern oder entfernen dort (oben links „mcp.json bearbeiten“).</p>}

      {server.leseFehler && <div className="fehlerleiste">Auslesen fehlgeschlagen: {server.leseFehler}</div>}
      {server.toolsGelesenAm && (
        <p className="hinweis">
          {server.tools.length} Tools, ausgelesen am {new Date(server.toolsGelesenAm).toLocaleString("de-DE")}. Tools heißen für den Agenten{" "}
          <code>{server.schluessel}-…</code>
        </p>
      )}

      <p className="hinweis">
        {server.agenten.length > 0
          ? `Benutzt von: ${server.agenten.join(", ")}. `
          : "Noch keinem Agenten zugeordnet – die Agenten benutzen ihn erst, wenn du ihn auf der Seite Agenten anhakst. "}
        Die Regeln je Tool (erlauben, Freigabe …) stellst du dort je Agent ein.
      </p>

      {server.tools.length === 0 ? (
        <p className="leer">
          {server.toolsGelesenAm
            ? "Der Server bietet keine Tools an."
            : server.leseFehler
              ? "Keine Tools."
              : "Noch nicht ausgelesen – das läuft nach dem Start im Hintergrund. Gleich die Seite neu öffnen oder „Tools neu auslesen“."}
        </p>
      ) : (
        <table className="tabelle">
          <thead>
            <tr>
              <th>Tool</th>
              <th>Beschreibung</th>
            </tr>
          </thead>
          <tbody>
            {server.tools.map((tool) => (
              <tr key={tool.name}>
                <td className="tool-name">
                  {tool.name}
                  {tool.nurLesend && <span className="marke-lesend" title="Laut Server ändert dieses Tool nichts">nur lesend</span>}
                </td>
                <td className="tool-beschreibung">{tool.beschreibung}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
