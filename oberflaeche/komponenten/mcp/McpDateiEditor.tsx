// Editor für mcp.json (Format wie bei GitHub Copilot in Eclipse oder VS Code). Nach dem Speichern liest die
// App die Tools neuer und geänderter Server aus; benutzen darf ein Agent einen Server erst, wenn er ihm auf der
// Seite Agenten zugeordnet ist.
import type { McpUebersicht } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";
import { MehrMenue } from "../MehrMenue.tsx";
import { Zeichen } from "../Zeichen.tsx";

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

// Steht im Tooltip statt als Text auf der Seite
const formatHilfe = [
  'Je Server ein Eintrag unter "servers" (oder "mcpServers"):',
  "– command, args, env, cwd zum Starten",
  "– type http bzw. sse mit url und headers für einen laufenden Server",
  "",
  "Der Name ist zugleich der Schlüssel in den Tool-Namen: nur Kleinbuchstaben, Ziffern und _.",
  "{workspace} in args, env oder cwd wird durch den Arbeitsordner der Aufgabe ersetzt.",
  "Nicht unterstützt: inputs und ${input:…}.",
].join("\n");

interface Eigenschaften {
  uebersicht: McpUebersicht;
  /** Text im Editor; null = unverändert gegenüber der Datei */
  entwurf: string | null;
  setzeEntwurf: (text: string | null) => void;
  beschaeftigt: boolean;
  aendere: (aktion: () => Promise<McpUebersicht>, danach?: () => void) => void;
}

export function McpDateiEditor({ uebersicht, entwurf, setzeEntwurf, beschaeftigt, aendere }: Eigenschaften) {
  const text = entwurf ?? uebersicht.text;
  return (
    <>
      <header className="seiten-kopf">
        <div className="seiten-kopf-titel">
          <h2>mcp.json</h2>
          <span className="seiten-kopf-zeile" title={uebersicht.datei}>
            {uebersicht.datei}
          </span>
        </div>
        <span className="knopf-symbol gross hilfe-zeichen" title={formatHilfe}>
          <Zeichen name="info" groesse={16} />
        </span>
        {entwurf !== null && (
          <button className="knopf leise" onClick={() => setzeEntwurf(null)} disabled={beschaeftigt}>
            Verwerfen
          </button>
        )}
        <button className="knopf haupt" onClick={() => aendere(() => api.speichereMcpDatei(text), () => setzeEntwurf(null))} disabled={beschaeftigt || entwurf === null}>
          Speichern
        </button>
        <MehrMenue
          eintraege={[
            { titel: "Neu einlesen", zeichen: "neuLaden", aktion: () => aendere(api.leseMcpDateiNeu, () => setzeEntwurf(null)), deaktiviert: beschaeftigt },
          ]}
        />
      </header>
      <div className="mcp-editor">
        {uebersicht.meldungen.length > 0 && (
          <div className="fehlerleiste mehrzeilig" title="Diese Einträge benutzt die App nicht">
            {uebersicht.meldungen.join("\n")}
          </div>
        )}
        <textarea className="editor" value={text} onChange={(e) => setzeEntwurf(e.target.value)} spellCheck={false} placeholder={beispiel} />
      </div>
    </>
  );
}
