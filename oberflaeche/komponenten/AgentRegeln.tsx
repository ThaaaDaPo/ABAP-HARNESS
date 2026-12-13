// Regeln eines Agenten je Tool, für jeden Server, den er benutzen darf. Änderungen wirken sofort.
// Dazu die Regel für skript_ausfuehren, wenn der Agent Skills mit Skripten hat.
import { useEffect, useState } from "react";
import { skriptServer, skriptTool } from "../../gemeinsam/skills.ts";
import type { ServerRegeln, ToolRegel } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { alleRegeln, regelErklaerung, regelTexte, ToolRegeln } from "./ToolRegeln.tsx";

interface Eigenschaften {
  agentId: string;
  /** Die gespeicherten Server des Agenten – nur für diese gibt es hier Regeln */
  mcpServer: string[];
  /** Skripte in den Skills des Agenten (Pfade wie „review: scripts/pruefe.mjs“) – nur dann die Skript-Regel */
  skripte: string[];
}

export function AgentRegeln({ agentId, mcpServer, skripte }: Eigenschaften) {
  const [regeln, setRegeln] = useState<ServerRegeln[]>([]);
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    api.holeRegelnDesAgenten(agentId).then(setRegeln).catch((e) => setFehler(e.message));
  }, [agentId]);

  async function setzeRegel(server: string, tool: string, regel: ToolRegel | "standard") {
    setBeschaeftigt(true);
    setFehler(null);
    try {
      setRegeln(await api.setzeToolRegel(agentId, server, tool, regel));
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  const benutzt = regeln.filter((r) => mcpServer.includes(r.schluessel) && r.schluessel !== skriptServer);
  const skriptRegel = regeln.find((r) => r.schluessel === skriptServer);

  return (
    <section className="agent-regeln">
      <h3>Regeln je Tool</h3>
      <p className="hinweis">Gelten nur für diesen Agenten und wirken sofort, auch in laufenden Chats.</p>
      {fehler && <div className="fehlerleiste">{fehler}</div>}
      {benutzt.length === 0 && skripte.length === 0 && <p className="leer">Der Agent benutzt keinen MCP-Server.</p>}
      {skriptRegel && skripte.length > 0 && (
        <div className="server-regeln tool-regeln">
          <h4>
            Skripte aus Skills <code>{skriptTool}</code>
          </h4>
          <p className="hinweis">{skriptRegel.tools[0]?.beschreibung}</p>
          <p className="hinweis">
            Skripte: {skripte.join(", ")}. Ein laufendes Skript kann alles, was dein Windows-Benutzer kann – die Freigabe-Karte zeigt
            deshalb den Quelltext. Im Probelauf eines Workflows braucht jedes Skript eine Freigabe.
          </p>
          <label className="standard-regel">
            Regel
            <select
              value={skriptRegel.regeln[skriptTool] ?? skriptRegel.standardRegel}
              onChange={(e) => setzeRegel(skriptServer, "*", e.target.value as ToolRegel)}
              disabled={beschaeftigt}
            >
              {alleRegeln.map((regel) => (
                <option key={regel} value={regel}>
                  {regelTexte[regel]} – {regelErklaerung[regel]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {benutzt.map((server) => (
        <div key={server.schluessel} className="server-regeln">
          <h4>
            {server.name} <code>{server.schluessel}-…</code>
          </h4>
          <ToolRegeln server={server} setzeRegel={(tool, regel) => setzeRegel(server.schluessel, tool, regel)} beschaeftigt={beschaeftigt} />
        </div>
      ))}
    </section>
  );
}
