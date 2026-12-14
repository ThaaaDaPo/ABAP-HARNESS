// Formular eines Agenten: oben Name, Beschreibung, Auftrag und Modell, darunter was er bekommt – Werkzeuge
// (MCP-Server, Workflows, Projekt-Werkzeuge), Skills, Instructions und Agenten, die er beauftragen darf (dann ist
// er ein Orchestrator, E-117). Hinzugefügt wird über die Leiste rechts (WerkzeugKatalog), entfernt mit dem ×.
// Gespeichert wird mit „Speichern“; die Regeln je Tool wirken dagegen sofort (useAgentRegeln).
// Der Sprachassistent bekommt keine MCP-Server, Skills oder Workflows – bei ihm stehen seine fest eingebauten
// Werkzeuge und Regeln (E-112, E-114), dazu Instructions und „Darf beauftragen“ wie bei jedem (E-118).
import { useState } from "react";
import type { WerkzeugBeschreibung } from "../../../gemeinsam/projekt.ts";
import { istSkript, skriptServer, skriptTool } from "../../../gemeinsam/skills.ts";
import type { Agent, AgentDaten, InstructionsUebersicht, McpServer, ModellInfo, SprachAgentInfo, WorkflowInfo } from "../../../gemeinsam/typen.ts";
import { startVon } from "../../../gemeinsam/workflow/pruefen.ts";
import { ModellWahl } from "../ModellWahl.tsx";
import { Zeichen } from "../Zeichen.tsx";
import { RegelWahl } from "./RegelWahl.tsx";
import { ServerZeile } from "./ServerZeile.tsx";
import { SprachFest, SprachWerkzeuge } from "./SprachAgentFest.tsx";
import { useAgentRegeln } from "./useAgentRegeln.ts";
import { WerkzeugKatalog, type KatalogEintrag, type Kategorie } from "./WerkzeugKatalog.tsx";
import { Bereich, Zuordnung } from "./Zuordnung.tsx";

interface Eigenschaften {
  agent: Agent;
  /** Alle Agenten – für „Darf beauftragen“ */
  agenten: Agent[];
  modelle: ModellInfo[];
  server: McpServer[];
  /** Null, solange noch nicht geladen */
  instructions: InstructionsUebersicht | null;
  workflows: WorkflowInfo[];
  projektWerkzeuge: WerkzeugBeschreibung[];
  /** Nur beim Sprachassistenten: was er fest dazubekommt */
  sprachInfo: SprachAgentInfo | null;
  speichere: (daten: AgentDaten) => void;
  beschaeftigt: boolean;
  /** Offener Reiter der Leiste rechts; null = zu */
  leiste: Kategorie | null;
  setzeLeiste: (kategorie: Kategorie | null) => void;
}

/** Nimmt einen Eintrag auf oder heraus. */
function umschalten(liste: string[], wert: string): string[] {
  return liste.includes(wert) ? liste.filter((w) => w !== wert) : [...liste, wert];
}

export function AgentFormular(e: Eigenschaften) {
  const { agent, agenten, instructions } = e;
  const istSprache = agent.id === "sprache";
  const { id: _id, ...gespeichert } = agent;
  const [daten, setDaten] = useState<AgentDaten>(gespeichert);
  const geaendert = JSON.stringify(daten) !== JSON.stringify(gespeichert);
  const setze = (teil: Partial<AgentDaten>) => setDaten((bisher) => ({ ...bisher, ...teil }));
  const regeln = useAgentRegeln(agent.id);

  // Nur Workflows mit „Start durch Agent“ sind wählbar
  const startbar = e.workflows.filter((w) => w.definition && startVon(w.definition).durchAgent);
  const andere = agenten.filter((a) => a.id !== agent.id);
  const skills = instructions?.skills ?? [];
  const alleInstructions = instructions?.instructions ?? [];
  // Skripte in den Skills des Agenten – dann gibt es die Regel für skript_ausfuehren
  const skripte = skills.filter((s) => daten.skills.includes(s.pfad)).flatMap((s) => s.dateien.filter(istSkript).map((d) => `${s.name}: ${d}`));
  const skriptRegel = regeln.regeln.find((r) => r.schluessel === skriptServer);

  const kategorien: Kategorie[] = istSprache ? ["instructions", "agenten"] : ["werkzeuge", "skills", "instructions", "agenten"];
  const offen = e.leiste && kategorien.includes(e.leiste) ? e.leiste : e.leiste ? kategorien[0] : null;

  const katalog: KatalogEintrag[] = [
    ...e.server.map((s) => ({
      kategorie: "werkzeuge" as const,
      gruppe: "MCP-Server",
      schluessel: `mcp:${s.schluessel}`,
      name: s.name,
      beschreibung: s.tools.length > 0 ? `${s.tools.length} Tools` : undefined,
      zeichen: "server" as const,
      zugeordnet: daten.mcpServer.includes(s.schluessel),
      umschalten: () => setze({ mcpServer: umschalten(daten.mcpServer, s.schluessel) }),
    })),
    ...startbar.map((w) => ({
      kategorie: "werkzeuge" as const,
      gruppe: "Workflows",
      schluessel: `wf:${w.id}`,
      name: w.definition!.name,
      beschreibung: w.definition!.beschreibung,
      zeichen: "workflow" as const,
      zugeordnet: daten.workflows.includes(w.id),
      umschalten: () => setze({ workflows: umschalten(daten.workflows, w.id) }),
    })),
    ...e.projektWerkzeuge.map((w) => ({
      kategorie: "werkzeuge" as const,
      gruppe: "Projekt",
      schluessel: `projekt:${w.name}`,
      name: w.name,
      beschreibung: w.beschreibung,
      zeichen: "buch" as const,
      zugeordnet: daten.projektTools.includes(w.name),
      umschalten: () => setze({ projektTools: umschalten(daten.projektTools, w.name) }),
    })),
    ...[...skills]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((s) => ({
        kategorie: "skills" as const,
        gruppe: "Skills",
        schluessel: s.pfad,
        name: s.name,
        beschreibung: s.beschreibung,
        zeichen: "denken" as const,
        zugeordnet: daten.skills.includes(s.pfad),
        umschalten: () => setze({ skills: umschalten(daten.skills, s.pfad) }),
      })),
    ...alleInstructions.map((i) => ({
      kategorie: "instructions" as const,
      gruppe: "Instructions",
      schluessel: i.pfad,
      name: i.pfad.replace(/\.instructions\.md$/, ""),
      beschreibung: i.beschreibung,
      zeichen: "datei" as const,
      zugeordnet: daten.instructions.includes(i.pfad),
      umschalten: () => setze({ instructions: umschalten(daten.instructions, i.pfad) }),
    })),
    ...andere.map((a) => ({
      kategorie: "agenten" as const,
      gruppe: "Agenten",
      schluessel: a.id,
      name: a.name,
      beschreibung: a.beschreibung,
      zeichen: "agent" as const,
      zugeordnet: daten.beauftragt.includes(a.id),
      umschalten: () => setze({ beauftragt: umschalten(daten.beauftragt, a.id) }),
    })),
  ];

  const anzahlWerkzeuge = daten.mcpServer.length + daten.workflows.length + (daten.projektTools.length > 0 ? 1 : 0);
  const oeffne = (k: Kategorie) => () => e.setzeLeiste(k);

  return (
    <>
      <form
        className="agent-inhalt"
        onSubmit={(ereignis) => {
          ereignis.preventDefault();
          e.speichere(daten);
        }}
      >
        <div className="agent-spalte">
          <div className="agent-felder">
            <label>
              <span>Name</span>
              <input value={daten.name} onChange={(x) => setze({ name: x.target.value })} />
            </label>
            <label title="So zeigt Copilot in Eclipse und VS Code den Agenten an (description).">
              <span>Beschreibung</span>
              <input value={daten.beschreibung} onChange={(x) => setze({ beschreibung: x.target.value })} placeholder="Wofür ist der Agent da?" />
            </label>
            <label title="Systemprompt. Die Instructions kommen dahinter.">
              <span>Auftrag</span>
              <textarea
                value={daten.auftrag}
                onChange={(x) => setze({ auftrag: x.target.value })}
                rows={10}
                placeholder="Wer ist der Agent, und wie soll er arbeiten?"
              />
            </label>
            <div
              className="agent-modell"
              title={
                istSprache
                  ? "Modell des Sprachassistenten im Gespräch."
                  : "Gilt, wenn der Agent beauftragt wird (Orchestrator, Sprachassistent, Workflow). Im Chat gilt die Wahl unter dem Eingabefeld."
              }
            >
              <span>{istSprache ? "Modell" : "Modell bei Aufträgen"}</span>
              <div className="modell-wahl im-formular">
                <ModellWahl modelle={e.modelle} wahl={daten.modellWahl} aendere={(modellWahl) => setze({ modellWahl })} standardText="Automatisch" />
              </div>
            </div>
          </div>

          {regeln.fehler && <div className="fehlerleiste">{regeln.fehler}</div>}

          {istSprache ? (
            <SprachWerkzeuge info={e.sprachInfo} darfBeauftragen={daten.beauftragt.length > 0} />
          ) : (
            <Bereich titel="Werkzeuge" anzahl={anzahlWerkzeuge} hinzufuegen={oeffne("werkzeuge")} leerText="Werkzeug hinzufügen">
              {daten.mcpServer.map((schluessel) => {
                const s = e.server.find((x) => x.schluessel === schluessel);
                return (
                  <ServerZeile
                    key={schluessel}
                    name={s?.name ?? schluessel}
                    fehlt={s ? undefined : "fehlt"}
                    regeln={regeln.regeln.find((r) => r.schluessel === schluessel) ?? null}
                    setzeRegel={(tool, regel) => regeln.setzeRegel(schluessel, tool, regel)}
                    beschaeftigt={regeln.beschaeftigt}
                    entfernen={() => setze({ mcpServer: umschalten(daten.mcpServer, schluessel) })}
                  />
                );
              })}
              {daten.workflows.map((id) => {
                const w = startbar.find((x) => x.id === id);
                return (
                  <Zuordnung
                    key={id}
                    zeichen="workflow"
                    name={w?.definition?.name ?? id}
                    beschreibung={w?.definition?.beschreibung || "Workflow"}
                    fehlt={w ? undefined : "fehlt oder ohne „Start durch Agent“"}
                    entfernen={() => setze({ workflows: umschalten(daten.workflows, id) })}
                  />
                );
              })}
              {/* Die Projekt-Werkzeuge als eine Zeile – einzeln an- und abwählen über die Leiste rechts */}
              {daten.projektTools.length > 0 && (
                <Zuordnung
                  zeichen="buch"
                  name="Projekt-Werkzeuge"
                  beschreibung={daten.projektTools.join(", ")}
                  titel="Nur in Chats eines Projekts; schreiben ohne Freigabe"
                  entfernen={() => setze({ projektTools: [] })}
                  details={
                    <div className="tool-liste">
                      {daten.projektTools.map((name) => (
                        <div key={name} className="tool-zeile">
                          <span className="tool-text">
                            <span className="tool-name">{name}</span>
                            <span className="tool-beschreibung">{e.projektWerkzeuge.find((w) => w.name === name)?.beschreibung}</span>
                          </span>
                          <button
                            type="button"
                            className="knopf-symbol"
                            onClick={() => setze({ projektTools: umschalten(daten.projektTools, name) })}
                            title="Entfernen"
                          >
                            <Zeichen name="kreuz" groesse={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  }
                />
              )}
            </Bereich>
          )}

          {!istSprache && (
            <Bereich titel="Skills" anzahl={daten.skills.length} hinzufuegen={oeffne("skills")} leerText="Skill hinzufügen">
              {daten.skills.map((pfad) => {
                const s = skills.find((x) => x.pfad === pfad);
                return (
                  <Zuordnung
                    key={pfad}
                    zeichen="denken"
                    name={s?.name ?? pfad}
                    beschreibung={s?.beschreibung}
                    fehlt={!instructions || s ? undefined : "Ordner fehlt"}
                    entfernen={() => setze({ skills: umschalten(daten.skills, pfad) })}
                  />
                );
              })}
              {skriptRegel && skripte.length > 0 && (
                <Zuordnung
                  zeichen="werkzeug"
                  name={skriptTool}
                  beschreibung={`${skripte.length} ${skripte.length === 1 ? "Skript" : "Skripte"} in den Skills`}
                  titel={`${skripte.join("\n")}\n\nEin Skript kann alles, was dein Windows-Benutzer kann – die Freigabe zeigt deshalb den Quelltext.`}
                  rechts={
                    <RegelWahl
                      wert={skriptRegel.regeln[skriptTool] ?? skriptRegel.standardRegel}
                      aendere={(regel) => regeln.setzeRegel(skriptServer, "*", regel)}
                      deaktiviert={regeln.beschaeftigt}
                    />
                  }
                />
              )}
            </Bereich>
          )}

          <Bereich titel="Instructions" anzahl={daten.instructions.length} hinzufuegen={oeffne("instructions")} leerText="Instruction hinzufügen">
            {instructions?.fehler && <span className="fehler-text">{instructions.fehler}</span>}
            {daten.instructions.map((pfad) => {
              const i = alleInstructions.find((x) => x.pfad === pfad);
              return (
                <Zuordnung
                  key={pfad}
                  zeichen="datei"
                  name={pfad.replace(/\.instructions\.md$/, "")}
                  beschreibung={i?.beschreibung}
                  fehlt={!instructions || i ? undefined : "Datei fehlt"}
                  entfernen={() => setze({ instructions: umschalten(daten.instructions, pfad) })}
                />
              );
            })}
          </Bereich>

          <Bereich titel="Darf beauftragen" anzahl={daten.beauftragt.length} hinzufuegen={oeffne("agenten")} leerText="Agent hinzufügen">
            {daten.beauftragt.map((id) => {
              const a = agenten.find((x) => x.id === id);
              const zurueck = a?.beauftragt.includes(agent.id);
              return (
                <Zuordnung
                  key={id}
                  zeichen="agent"
                  name={a?.name ?? id}
                  beschreibung={a?.beschreibung}
                  fehlt={a ? undefined : "fehlt"}
                  marke={
                    a && a.beauftragt.length > 0 ? (
                      <span
                        className="marke"
                        title={`Beauftragt selbst weiter${zurueck ? " – auch diesen Agenten; den Rückweg sperrt die App" : ""}. Wer in der Auftragskette schon oben steht, wird darunter nicht noch einmal beauftragt.`}
                      >
                        Orchestrator
                      </span>
                    ) : undefined
                  }
                  entfernen={() => setze({ beauftragt: umschalten(daten.beauftragt, id) })}
                />
              );
            })}
            {daten.beauftragt.length > 0 && (
              <label
                className="auftraege-grenze"
                title={istSprache ? "Je Äußerung" : "Im Chat je Nachricht, als Beauftragter je Auftrag, im Workflow je Ausführung"}
              >
                Höchstens
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={daten.maxAuftraege}
                  onChange={(x) => setze({ maxAuftraege: Math.round(Number(x.target.value)) })}
                />
                Aufträge
              </label>
            )}
          </Bereich>

          {istSprache && <SprachFest info={e.sprachInfo} />}
        </div>

        {geaendert && (
          <div className="speicher-leiste">
            <span>Ungespeicherte Änderungen</span>
            <span className="leiste-luecke" />
            <button type="button" className="knopf leise" onClick={() => setDaten(gespeichert)} disabled={e.beschaeftigt}>
              Verwerfen
            </button>
            <button type="submit" className="knopf haupt" disabled={e.beschaeftigt}>
              Speichern
            </button>
          </div>
        )}
      </form>

      {offen && (
        <WerkzeugKatalog
          kategorien={kategorien}
          kategorie={offen}
          waehle={e.setzeLeiste}
          eintraege={katalog}
          gruppenTitel={{ Workflows: "Nur Workflows mit „Start durch Agent“", Projekt: "Nur in Chats eines Projekts; schreiben ohne Freigabe" }}
          schliessen={() => e.setzeLeiste(null)}
        />
      )}
    </>
  );
}
