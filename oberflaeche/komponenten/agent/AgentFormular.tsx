// Formular eines Agenten. In der Mitte: Name, Beschreibung, Auftrag, Modell und darunter die Werkzeuge mit ihren
// Freigabe-Regeln – nur, was eingeschaltet ist. Zugeordnet wird ausschließlich über die Leiste rechts
// (WerkzeugKatalog): MCP-Server und eingebaute Werkzeuge (aufklappbar, jedes Tool an/aus), Workflows, Skills,
// Instructions und Agenten, die er beauftragen darf (dann ist er ein Orchestrator, E-117).
// Gespeichert wird mit „Speichern“; Regeln und An/Aus der Tools wirken dagegen sofort (useAgentRegeln).
// Der Sprachassistent bekommt keine MCP-Server, Skills oder Workflows – bei ihm stehen seine fest eingebauten
// Werkzeuge und Regeln (E-112, E-114), dazu Instructions und „Darf beauftragen“ wie bei jedem (E-118).
// Der Einrichter hat dazu seine Werkzeuge „Einrichtung“ (E-174); ihn selbst bietet „Darf beauftragen“ nirgends an.
import { useState } from "react";
import { eingebautServer, eingebautStandardRegel } from "../../../gemeinsam/eingebaut.ts";
import { einrichtungServer, nurDirekt } from "../../../gemeinsam/einrichter.ts";
import { istSkript, skriptServer, skriptTool } from "../../../gemeinsam/skills.ts";
import type { Agent, AgentDaten, InstructionsUebersicht, McpServer, ModellInfo, ServerRegeln, SprachAgentInfo, ToolRegel, WorkflowInfo } from "../../../gemeinsam/typen.ts";
import { startVon } from "../../../gemeinsam/workflow/pruefen.ts";
import { ModellWahl } from "../ModellWahl.tsx";
import { RegelKopf } from "./RegelPaar.tsx";
import { ServerRegelPaar, ServerZeile, toolAn } from "./ServerZeile.tsx";
import { SprachFest, SprachWerkzeuge } from "./SprachAgentFest.tsx";
import { useAgentRegeln } from "./useAgentRegeln.ts";
import { WerkzeugKatalog, type KatalogEintrag, type KatalogTool, type Kategorie } from "./WerkzeugKatalog.tsx";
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

const fehlt = { text: "fehlt", art: "fehler" as const };

export function AgentFormular(e: Eigenschaften) {
  const { agent, agenten, instructions } = e;
  const istSprache = agent.id === "sprache";
  const { id: _id, ...gespeichert } = agent;
  const [daten, setDaten] = useState<AgentDaten>(gespeichert);
  const geaendert = JSON.stringify(daten) !== JSON.stringify(gespeichert);
  const setze = (teil: Partial<AgentDaten>) => setDaten((bisher) => ({ ...bisher, ...teil }));
  const regeln = useAgentRegeln(agent.id);
  const regelnVon = (schluessel: string) => regeln.regeln.find((r) => r.schluessel === schluessel) ?? null;
  const istEingebauterServer = (schluessel: string) => e.server.some((s) => s.schluessel === schluessel && s.eingebaut);

  // Nur Workflows mit „Start durch Agent“ sind wählbar
  const startbar = e.workflows.filter((w) => w.definition && startVon(w.definition).durchAgent);
  // Den Einrichter beauftragt niemand (E-174)
  const andere = agenten.filter((a) => a.id !== agent.id && !nurDirekt(a.id));
  const skills = instructions?.skills ?? [];
  const alleInstructions = instructions?.instructions ?? [];
  // Skripte in den Skills des Agenten – dann gibt es das Werkzeug skript_ausfuehren
  const skripte = skills.filter((s) => daten.skills.includes(s.pfad)).flatMap((s) => s.dateien.filter(istSkript).map((d) => `${s.name}: ${d}`));
  const skriptRegel = regelnVon(skriptServer);
  const eingebaut = regelnVon(eingebautServer);
  // Nur beim Einrichter: seine Werkzeuge (E-174)
  const einrichtung = regelnVon(einrichtungServer);

  /**
   * Ein Tool aus- bzw. wieder einschalten. Aus = eigene Regel „Verbieten“. An = eigene Regel weg; ist die
   * Standardregel selbst „Verbieten“ (ältere Dateien), bekommt das Tool die sichere Regel des Servers.
   */
  function schalteTool(r: ServerRegeln, tool: string, an: ToolRegel = "freigabe") {
    if (toolAn(r, tool)) return regeln.setzeRegel(r.schluessel, tool, "verbieten");
    return regeln.setzeRegel(r.schluessel, tool, r.standardRegel === "verbieten" ? an : "standard");
  }
  const toolsVon = (r: ServerRegeln | null, an?: ToolRegel): KatalogTool[] =>
    (r?.tools ?? []).map((t) => ({ name: t.name, beschreibung: t.beschreibung, an: toolAn(r!, t.name), umschalten: () => schalteTool(r!, t.name, an) }));

  const kategorien: Kategorie[] = istSprache ? ["instructions", "agenten"] : ["werkzeuge", "skills", "instructions", "agenten"];
  const offen = e.leiste && kategorien.includes(e.leiste) ? e.leiste : e.leiste ? kategorien[0] : null;

  // Zugeordnet, aber nicht (mehr) vorhanden: steht trotzdem in der Leiste, damit es sich entfernen lässt
  const fehlende = (liste: string[], vorhanden: string[]) => liste.filter((x) => !vorhanden.includes(x));

  // Wie auf der MCP-Seite: eingebaute Server (ADT, Outlook) und Werkzeuge oben, darunter die hinzugefügten
  const server = [...e.server].sort((a, b) => Number(b.eingebaut) - Number(a.eingebaut));
  const katalog: KatalogEintrag[] = [
    ...server.map((s) => ({
      kategorie: "werkzeuge" as const,
      gruppe: s.eingebaut ? "Eingebaut" : "Hinzugefügt",
      schluessel: `mcp:${s.schluessel}`,
      name: s.name,
      beschreibung: s.tools.length === 0 ? "Tools noch nicht ausgelesen" : undefined,
      zeichen: "server" as const,
      zugeordnet: daten.mcpServer.includes(s.schluessel),
      umschalten: () => setze({ mcpServer: umschalten(daten.mcpServer, s.schluessel) }),
      tools: toolsVon(regelnVon(s.schluessel)),
    })),
    ...fehlende(daten.mcpServer, e.server.map((s) => s.schluessel)).map((schluessel) => ({
      kategorie: "werkzeuge" as const,
      gruppe: "Hinzugefügt",
      schluessel: `mcp:${schluessel}`,
      name: schluessel,
      zeichen: "server" as const,
      zugeordnet: true,
      marke: fehlt,
      umschalten: () => setze({ mcpServer: umschalten(daten.mcpServer, schluessel) }),
    })),
    // Hat jeder Agent – nur aufklappen und einzelne ausschalten. skript_ausfuehren nur mit Skripten in den Skills.
    {
      kategorie: "werkzeuge" as const,
      gruppe: "Eingebaut",
      schluessel: "eingebaut",
      name: "Eingebaute Werkzeuge",
      zeichen: "werkzeug" as const,
      zugeordnet: true,
      tools: [...toolsVon(eingebaut, eingebautStandardRegel), ...(skripte.length > 0 ? toolsVon(skriptRegel) : [])],
    },
    ...(einrichtung
      ? [
          {
            kategorie: "werkzeuge" as const,
            gruppe: "Eingebaut",
            schluessel: einrichtungServer,
            name: einrichtung.name,
            zeichen: "einstellungen" as const,
            zugeordnet: true,
            tools: toolsVon(einrichtung),
          },
        ]
      : []),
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
    ...fehlende(daten.workflows, startbar.map((w) => w.id)).map((id) => ({
      kategorie: "werkzeuge" as const,
      gruppe: "Workflows",
      schluessel: `wf:${id}`,
      name: id,
      zeichen: "workflow" as const,
      zugeordnet: true,
      marke: { ...fehlt, titel: "Fehlt oder ohne „Start durch Agent“" },
      umschalten: () => setze({ workflows: umschalten(daten.workflows, id) }),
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
    ...(instructions ? fehlende(daten.skills, skills.map((s) => s.pfad)) : []).map((pfad) => ({
      kategorie: "skills" as const,
      gruppe: "Skills",
      schluessel: pfad,
      name: pfad,
      zeichen: "denken" as const,
      zugeordnet: true,
      marke: fehlt,
      umschalten: () => setze({ skills: umschalten(daten.skills, pfad) }),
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
    ...(instructions ? fehlende(daten.instructions, alleInstructions.map((i) => i.pfad)) : []).map((pfad) => ({
      kategorie: "instructions" as const,
      gruppe: "Instructions",
      schluessel: pfad,
      name: pfad.replace(/\.instructions\.md$/, ""),
      zeichen: "datei" as const,
      zugeordnet: true,
      marke: fehlt,
      umschalten: () => setze({ instructions: umschalten(daten.instructions, pfad) }),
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
      marke:
        a.beauftragt.length > 0
          ? {
              text: "Orchestrator",
              titel: `Beauftragt selbst weiter${a.beauftragt.includes(agent.id) ? " – auch diesen Agenten; den Rückweg sperrt die App" : ""}. Wer in der Auftragskette schon oben steht, wird darunter nicht noch einmal beauftragt.`,
            }
          : undefined,
    })),
    ...fehlende(daten.beauftragt, andere.map((a) => a.id)).map((id) => ({
      kategorie: "agenten" as const,
      gruppe: "Agenten",
      schluessel: id,
      name: id,
      zeichen: "agent" as const,
      zugeordnet: true,
      marke: fehlt,
      umschalten: () => setze({ beauftragt: umschalten(daten.beauftragt, id) }),
    })),
  ];

  const ordnerFehler = instructions?.fehler ? <p className="fehler-text hinzu-hinweis">{instructions.fehler}</p> : null;
  const auftraegeGrenze =
    daten.beauftragt.length > 0 ? (
      <label className="auftraege-grenze" title={istSprache ? "Je Äußerung" : "Im Chat je Nachricht, als Beauftragter je Auftrag, im Workflow je Ausführung"}>
        Höchstens
        <input type="number" min={1} max={50} value={daten.maxAuftraege} onChange={(x) => setze({ maxAuftraege: Math.round(Number(x.target.value)) })} />
        Aufträge
      </label>
    ) : null;

  const skriptAn = skriptRegel !== null && skripte.length > 0 && toolAn(skriptRegel, skriptTool);
  const eingebautAn = eingebaut !== null && eingebaut.tools.some((t) => toolAn(eingebaut, t.name));
  const einrichtungAn = einrichtung !== null && einrichtung.tools.some((t) => toolAn(einrichtung, t.name));
  const anzahlWerkzeuge = daten.mcpServer.length + (eingebautAn ? 1 : 0) + (skriptAn ? 1 : 0) + (einrichtungAn ? 1 : 0);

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
            <Bereich titel="Werkzeuge" anzahl={anzahlWerkzeuge} hinzufuegen={() => e.setzeLeiste("werkzeuge")} leerText="Werkzeug hinzufügen">
              {anzahlWerkzeuge > 0 && <RegelKopf />}
              {[...daten.mcpServer]
                .sort((a, b) => Number(istEingebauterServer(b)) - Number(istEingebauterServer(a)))
                .map((schluessel) => {
                  const s = e.server.find((x) => x.schluessel === schluessel);
                  return (
                    <ServerZeile
                      key={schluessel}
                      name={s?.name ?? schluessel}
                      fehlt={s ? undefined : "fehlt"}
                      regeln={regelnVon(schluessel)}
                      setzeRegel={(tool, regel, umgebung) => regeln.setzeRegel(schluessel, tool, regel, umgebung)}
                      beschaeftigt={regeln.beschaeftigt}
                    />
                  );
                })}
              {eingebaut && eingebautAn && (
                <ServerZeile
                  name={eingebaut.name}
                  zeichen="werkzeug"
                  titel="Hat jeder Agent. projekt_* nur in Chats eines Projekts."
                  regeln={eingebaut}
                  setzeRegel={(tool, regel, umgebung) => regeln.setzeRegel(eingebautServer, tool, regel, umgebung)}
                  beschaeftigt={regeln.beschaeftigt}
                />
              )}
              {einrichtung && einrichtungAn && (
                <ServerZeile
                  name={einrichtung.name}
                  zeichen="einstellungen"
                  titel="Nur in deinem eigenen Chat mit dem Einrichter"
                  regeln={einrichtung}
                  setzeRegel={(tool, regel, umgebung) => regeln.setzeRegel(einrichtungServer, tool, regel, umgebung)}
                  beschaeftigt={regeln.beschaeftigt}
                />
              )}
              {skriptRegel && skriptAn && (
                <Zuordnung
                  zeichen="werkzeug"
                  name={skriptTool}
                  beschreibung={`${skripte.length} ${skripte.length === 1 ? "Skript" : "Skripte"} in den Skills`}
                  titel={`${skripte.join("\n")}\n\nEin Skript kann alles, was dein Windows-Benutzer kann – die Freigabe zeigt deshalb den Quelltext.`}
                  rechts={
                    <ServerRegelPaar
                      regeln={skriptRegel}
                      setzeRegel={(_tool, regel, umgebung) => regeln.setzeRegel(skriptServer, "*", regel, umgebung)}
                      beschaeftigt={regeln.beschaeftigt}
                      ohnePfeil
                    />
                  }
                />
              )}
            </Bereich>
          )}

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
          gruppenTitel={{ Workflows: "Nur Workflows mit „Start durch Agent“", Hinzugefügt: "MCP-Server aus mcp.json" }}
          oben={{ skills: ordnerFehler, instructions: ordnerFehler, agenten: auftraegeGrenze }}
          beschaeftigt={regeln.beschaeftigt}
          schliessen={() => e.setzeLeiste(null)}
        />
      )}
    </>
  );
}
