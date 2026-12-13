// Agenten-Seite: links die Agenten, rechts der gewählte mit Formular und Regeln je Tool.
// Jeder Agent ist eine Datei agents/<id>.agent.md im Instructions-Ordner (E-145) – im Format von GitHub Copilot,
// deshalb Import/Export und wie bei Skills zwei Modi: „Formular“ und „Markdown“ (die Datei als Text).
import { useEffect, useState } from "react";
import type { Agent, AgentDaten, InstructionsUebersicht, McpServer, ModellInfo, SprachAgentInfo, WorkflowInfo } from "../../gemeinsam/typen.ts";
import { istSkript } from "../../gemeinsam/skills.ts";
import * as api from "../api.ts";
import { AgentFormular } from "../komponenten/AgentFormular.tsx";
import { AgentImport } from "../komponenten/AgentImport.tsx";
import { AgentMarkdown } from "../komponenten/AgentMarkdown.tsx";
import { AgentRegeln } from "../komponenten/AgentRegeln.tsx";
import { Zeichen } from "../komponenten/Zeichen.tsx";

type Modus = "formular" | "markdown";
const modusSchluessel = "agenten-modus";

export function AgentenSeite() {
  const [agenten, setAgenten] = useState<Agent[]>([]);
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [modelle, setModelle] = useState<ModellInfo[]>([]);
  const [server, setServer] = useState<McpServer[]>([]);
  const [instructions, setInstructions] = useState<InstructionsUebersicht | null>(null);
  const [workflows, setWorkflows] = useState<WorkflowInfo[]>([]);
  const [sprachInfo, setSprachInfo] = useState<SprachAgentInfo | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [modus, setModus] = useState<Modus>(() => (localStorage.getItem(modusSchluessel) === "markdown" ? "markdown" : "formular"));

  useEffect(() => localStorage.setItem(modusSchluessel, modus), [modus]);

  useEffect(() => {
    api
      .holeAgenten()
      .then((liste) => {
        setAgenten(liste);
        setGewaehlt((bisher) => bisher ?? liste[0]?.id ?? null);
      })
      .catch((e) => setFehler(e.message));
    api.holeModelle().then(setModelle).catch((e) => setFehler(`Modelle: ${e.message}`));
    api.holeMcpUebersicht().then((u) => setServer(u.server)).catch((e) => setFehler(e.message));
    api.holeInstructions().then(setInstructions).catch((e) => setFehler(e.message));
    api.holeWorkflows().then((antwort) => setWorkflows(antwort.workflows)).catch((e) => setFehler(e.message));
    api.holeSprachAgentInfo().then(setSprachInfo).catch((e) => setFehler(`Sprachassistent: ${e.message}`));
  }, []);

  /** Skripte in den gespeicherten Skills des Agenten – dann gibt es die Regel für skript_ausfuehren */
  function skripteDes(skills: string[]): string[] {
    return (instructions?.skills ?? [])
      .filter((s) => skills.includes(s.pfad))
      .flatMap((s) => s.dateien.filter(istSkript).map((d) => `${s.name}: ${d}`));
  }

  /** Führt eine Änderung aus und lädt danach die Liste neu. */
  async function aendere(aktion: () => Promise<Agent | void>) {
    setBeschaeftigt(true);
    setFehler(null);
    setMeldung(null);
    try {
      const agent = await aktion();
      setAgenten(await api.holeAgenten());
      if (agent) setGewaehlt(agent.id);
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  const aktuell = agenten.find((a) => a.id === gewaehlt) ?? null;

  function loesche(agent: Agent) {
    if (!confirm(`Agent „${agent.name}“ löschen? Seine Chats übernimmt der Standard-Agent.`)) return;
    aendere(async () => {
      await api.loescheAgent(agent.id);
      setGewaehlt(null);
    });
  }

  function legeAn() {
    const name = prompt("Name des Agenten (z. B. ABAP-Entwickler – daraus wird abap-entwickler.agent.md):");
    if (name?.trim()) aendere(() => api.legeAgentAn(name.trim()));
  }

  return (
    <div className="zweispaltig">
      <aside className="seiten-liste">
        <button className="knopf haupt" onClick={legeAn} disabled={beschaeftigt}>
          Neuer Agent
        </button>
        <div className="knopfreihe import-knoepfe">
          <AgentImport
            deaktiviert={beschaeftigt}
            meldeFehler={setFehler}
            importiert={(id, verworfen) =>
              aendere(async () => {
                setGewaehlt(id);
                // Sichtbar machen, was der Import weggelassen hat (E-114)
                setMeldung(verworfen.length > 0 ? `Importiert. Nicht übernommen, weil die App es nicht kennt: ${verworfen.join(", ")}` : "Importiert.");
              })
            }
          />
        </div>
        {agenten.map((a) => (
          <button
            key={a.id}
            className={a.id === gewaehlt ? "listen-eintrag aktiv" : "listen-eintrag"}
            onClick={() => {
              setGewaehlt(a.id);
              setFehler(null);
            }}
          >
            <span className="chat-titel">{a.name}</span>
            {a.id === "standard" && <span className="status-marke">Standard</span>}
            {a.id === "sprache" && <span className="status-marke">Mikrofon im Chat</span>}
          </button>
        ))}
      </aside>

      <section className="detail">
        {fehler && <div className="fehlerleiste">{fehler}</div>}
        {meldung && <div className="meldeleiste">{meldung}</div>}
        {!aktuell && <div className="leer mitte">Wähle links einen Agenten oder lege einen neuen an.</div>}

        {aktuell && (
          <>
            <div className="server-kopf">
              <div>
                <h2>{aktuell.name}</h2>
                <p className="hinweis">
                  <code>agents/{aktuell.id}.agent.md</code> im Instructions-Ordner
                </p>
              </div>
              <div className="knopfreihe">
                <div className="modus-umschalter" role="tablist" aria-label="Ansicht">
                  {(["formular", "markdown"] as const).map((m) => (
                    <button key={m} type="button" role="tab" aria-selected={modus === m} className={modus === m ? "aktiv" : ""} onClick={() => setModus(m)}>
                      {m === "formular" ? "Formular" : "Markdown"}
                    </button>
                  ))}
                </div>
                <a className="knopf klein" href={api.agentExportAdresse(aktuell.id)} download title="Die Datei für Copilot in Eclipse oder VS Code (.github/agents/)">
                  <Zeichen name="herunterladen" groesse={13} /> Exportieren
                </a>
                <button className="knopf" onClick={() => aendere(() => api.kopiereAgent(aktuell.id))} disabled={beschaeftigt} title="Neuer Agent mit denselben Einstellungen und Regeln">
                  Kopieren
                </button>
                {aktuell.id !== "standard" && aktuell.id !== "sprache" && (
                  <button className="knopf" onClick={() => loesche(aktuell)} disabled={beschaeftigt}>
                    Löschen
                  </button>
                )}
              </div>
            </div>
            {modus === "markdown" && (
              <AgentMarkdown key={aktuell.id} agentId={aktuell.id} meldeFehler={setFehler} gespeichert={() => aendere(async () => {})} />
            )}
            {/* key: Beim Wechsel des Agenten oder nach dem Speichern startet das Formular mit dem gespeicherten Stand */}
            {modus === "formular" && (
              <AgentFormular
                key={`${aktuell.id}-${JSON.stringify(aktuell)}`}
                agent={aktuell}
                agenten={agenten}
                modelle={modelle}
                server={server}
                instructions={instructions}
                workflows={workflows}
                speichere={(daten: AgentDaten) => aendere(() => api.speichereAgent(aktuell.id, daten))}
                beschaeftigt={beschaeftigt}
                sprachInfo={sprachInfo}
              />
            )}
            {/* Der Sprachassistent hat keine MCP-Tools – Regeln je Tool gibt es bei ihm nicht. Im Markdown-Modus
                stehen die Regeln in der Datei (regeln:) – zwei Stellen zum Ändern wären verwirrend. */}
            {modus === "formular" && aktuell.id !== "sprache" && (
              <AgentRegeln agentId={aktuell.id} mcpServer={aktuell.mcpServer} skripte={skripteDes(aktuell.skills)} />
            )}
          </>
        )}
      </section>
    </div>
  );
}
