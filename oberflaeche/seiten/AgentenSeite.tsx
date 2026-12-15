// Agenten-Seite: links die Agenten – oben die eingebauten (Standard, Sprachassistent, Einrichter), darunter die
// hinzugefügten mit Import und „+“ –, in der Mitte der gewählte mit den Freigabe-Regeln seiner Werkzeuge, rechts
// die Leiste, über die alles zugeordnet wird: Werkzeuge (Tools einzeln an/aus), Skills, Instructions und Agenten. Jeder Agent ist eine Datei agents/<id>.agent.md im Instructions-Ordner
// (E-145) – im Format von GitHub Copilot, deshalb Import/Export und zwei Ansichten: „Formular“ und „Markdown“.
import { useEffect, useState } from "react";
import { einrichterId } from "../../gemeinsam/einrichter.ts";
import type { Agent, AgentDaten, InstructionsUebersicht, McpServer, ModellInfo, SprachAgentInfo, WorkflowInfo } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { AgentFormular } from "../komponenten/agent/AgentFormular.tsx";
import { AgentImport } from "../komponenten/agent/AgentImport.tsx";
import { AgentMarkdown } from "../komponenten/agent/AgentMarkdown.tsx";
import type { Kategorie } from "../komponenten/agent/WerkzeugKatalog.tsx";
import { MehrMenue } from "../komponenten/MehrMenue.tsx";
import { Zeichen } from "../komponenten/Zeichen.tsx";

type Modus = "formular" | "markdown";

/** Bringt die App mit, lassen sich nicht löschen: der Standard-Agent, der Sprachassistent und der Einrichter */
const istFest = (id: string) => id === "standard" || id === "sprache" || id === einrichterId;
const festTitel: Record<string, string> = {
  sprache: "Die Stimme im Chat (Mikrofon)",
  [einrichterId]: "Nur im Chat mit dir – kein anderer Agent, Workflow oder Zeitplan kann ihn beauftragen",
};
const modusSchluessel = "agenten-modus";
const leisteSchluessel = "agenten-leiste";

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
  // Die Leiste rechts ist anfangs offen; geschlossen bleibt sie zu, bis ein „+“ sie wieder öffnet
  const [leiste, setLeiste] = useState<Kategorie | null>(() => {
    const gemerkt = localStorage.getItem(leisteSchluessel);
    return gemerkt === "zu" ? null : ((gemerkt as Kategorie | null) ?? "werkzeuge");
  });

  useEffect(() => localStorage.setItem(modusSchluessel, modus), [modus]);
  useEffect(() => localStorage.setItem(leisteSchluessel, leiste ?? "zu"), [leiste]);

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
  const fest = aktuell ? istFest(aktuell.id) : false;

  const eintrag = (a: Agent) => (
    <button
      key={a.id}
      className={a.id === gewaehlt ? "listen-eintrag zweizeilig aktiv" : "listen-eintrag zweizeilig"}
      onClick={() => {
        setGewaehlt(a.id);
        setFehler(null);
        setMeldung(null);
      }}
      title={festTitel[a.id]}
    >
      <span className="listen-name">
        {a.name}
        {a.id === "standard" && <span className="marke">Standard</span>}
      </span>
      {a.beschreibung && <span className="listen-unterzeile">{a.beschreibung}</span>}
    </button>
  );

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
        <div className="listen-titel erster">Eingebaut</div>
        {agenten.filter((a) => istFest(a.id)).map(eintrag)}

        <div className="listen-titel mit-knopf">
          <span className="listen-titel-text">Hinzugefügt</span>
          <span className="listen-knoepfe">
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
            <button className="knopf-symbol" onClick={legeAn} disabled={beschaeftigt} title="Neuer Agent">
              <Zeichen name="plus" groesse={14} />
            </button>
          </span>
        </div>
        {agenten.filter((a) => !istFest(a.id)).map(eintrag)}
        {agenten.length > 0 && agenten.every((a) => istFest(a.id)) && <p className="leer klein">Noch keine</p>}
      </aside>

      <section className="agent-seite">
        {aktuell ? (
          <>
            <header className="seiten-kopf">
              <div className="seiten-kopf-titel">
                <h2>{aktuell.name}</h2>
              </div>
              <div className="modus-umschalter" role="tablist" aria-label="Ansicht">
                {(["formular", "markdown"] as const).map((m) => (
                  <button key={m} type="button" role="tab" aria-selected={modus === m} className={modus === m ? "aktiv" : ""} onClick={() => setModus(m)}>
                    {m === "formular" ? "Formular" : "Markdown"}
                  </button>
                ))}
              </div>
              {modus === "formular" && (
                <button
                  type="button"
                  className={`knopf-symbol gross spalten-knopf${leiste ? " offen" : ""}`}
                  onClick={() => setLeiste(leiste ? null : "werkzeuge")}
                  title={leiste ? "Leiste schließen" : "Werkzeuge, Skills, Instructions, Agenten"}
                >
                  <Zeichen name="spalte" groesse={16} />
                </button>
              )}
              <MehrMenue
                eintraege={[
                  { titel: "Exportieren", zeichen: "herunterladen", herunterladen: api.agentExportAdresse(aktuell.id) },
                  { titel: "Kopieren", zeichen: "kopieren", aktion: () => aendere(() => api.kopiereAgent(aktuell.id)), deaktiviert: beschaeftigt },
                  ...(fest ? [] : [{ titel: "Löschen", zeichen: "papierkorb" as const, aktion: () => loesche(aktuell), gefaehrlich: true, deaktiviert: beschaeftigt }]),
                ]}
              />
            </header>
            {fehler && <div className="fehlerleiste">{fehler}</div>}
            {meldung && <div className="meldeleiste">{meldung}</div>}

            <div className="agent-koerper">
              {modus === "markdown" && (
                <div className="agent-inhalt">
                  <div className="agent-spalte">
                    <AgentMarkdown key={aktuell.id} agentId={aktuell.id} meldeFehler={setFehler} gespeichert={() => aendere(async () => {})} />
                  </div>
                </div>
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
                  sprachInfo={sprachInfo}
                  speichere={(daten: AgentDaten) => aendere(() => api.speichereAgent(aktuell.id, daten))}
                  beschaeftigt={beschaeftigt}
                  leiste={leiste}
                  setzeLeiste={setLeiste}
                />
              )}
            </div>
          </>
        ) : (
          <>
            {fehler && <div className="fehlerleiste">{fehler}</div>}
            <div className="leer mitte">Kein Agent gewählt.</div>
          </>
        )}
      </section>
    </div>
  );
}
