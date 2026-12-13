// Markdown-Modus der Agenten-Seite: die Datei <id>.agent.md als Text, so wie sie im Ordner liegt (E-145).
// Gespeichert wird der Text, wie er hier steht; der Server prüft ihn wie das Formular.
import { useEffect, useState } from "react";
import type { Agent } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";

interface Eigenschaften {
  agentId: string;
  /** Nach dem Speichern: Liste neu laden */
  gespeichert: (agent: Agent) => void;
  meldeFehler: (text: string | null) => void;
}

export function AgentMarkdown({ agentId, gespeichert, meldeFehler }: Eigenschaften) {
  const [geladen, setGeladen] = useState<string | null>(null);
  const [entwurf, setEntwurf] = useState("");
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const geaendert = geladen !== null && entwurf !== geladen;

  useEffect(() => {
    setGeladen(null);
    api
      .holeAgentDatei(agentId)
      .then(({ text }) => {
        setGeladen(text);
        setEntwurf(text);
      })
      .catch((e) => meldeFehler(e.message));
  }, [agentId]);

  async function speichere() {
    if (!geaendert || beschaeftigt) return;
    setBeschaeftigt(true);
    meldeFehler(null);
    try {
      const agent = await api.speichereAgentDatei(agentId, entwurf);
      setGeladen(entwurf);
      gespeichert(agent);
    } catch (e) {
      meldeFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  if (geladen === null) return <p className="leer">Lädt …</p>;
  return (
    <div className="datei-bereich">
      <div className="editor-leiste">
        <span className="leiste-luecke" />
        {geaendert && <span className="ungespeichert">Ungespeichert</span>}
        <button type="button" className="knopf klein" onClick={() => setEntwurf(geladen)} disabled={!geaendert || beschaeftigt}>
          Verwerfen
        </button>
        <button type="button" className="knopf klein haupt" onClick={speichere} disabled={!geaendert || beschaeftigt} title="Speichern (Strg+S)">
          Speichern
        </button>
      </div>
      <textarea
        className="editor"
        value={entwurf}
        onChange={(e) => setEntwurf(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault();
            speichere();
          }
        }}
        spellCheck={false}
      />
      <p className="hinweis">
        Format von GitHub Copilot (Eclipse, VS Code): <code>name</code>, <code>description</code>, <code>model</code>, <code>tools</code> (MCP-Server
        als <code>server/*</code>), darunter der Auftrag. Nur für diese App: <code>denkaufwand</code>, <code>kontext</code>, <code>instructions</code>,{" "}
        <code>skills</code>, <code>workflows</code>, <code>beauftragt</code>, <code>max-auftraege</code>, <code>projekt-tools</code> und{" "}
        <code>regeln</code> (z. B. <code>adt/*: freigabe</code>). Einträge unter <code>tools</code> ohne <code>/</code> (z. B. <code>edit</code>)
        haben hier keine Wirkung.
      </p>
    </div>
  );
}
