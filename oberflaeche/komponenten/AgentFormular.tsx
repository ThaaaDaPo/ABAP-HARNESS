// Formular eines Agenten: Name, Auftrag, Standardmodell, MCP-Server, Instructions, Skills, Workflows,
// Projekt-Werkzeuge und welche Agenten er beauftragen darf (dann ist er ein Orchestrator – im Chat und im Workflow).
// Gespeichert wird mit „Speichern“; die Regeln je Tool darunter (AgentRegeln) wirken sofort.
// Beim Sprachassistenten stehen statt MCP-Server, Skills und Workflows (die er nicht bekommt) seine fest
// eingebauten Werkzeuge und Regeln – sichtbar, nicht änderbar. „Darf beauftragen“ hat er wie jeder (E-118).
// Orchestratoren lassen sich beauftragen und beauftragen dann weiter (E-117); nur Kreise sperrt die App.
import { useState } from "react";
import { startVon } from "../../gemeinsam/workflow/pruefen.ts";
import type { Agent, AgentDaten, InstructionsUebersicht, McpServer, ModellInfo, SprachAgentInfo, WorkflowInfo } from "../../gemeinsam/typen.ts";
import { ModellWahl } from "./ModellWahl.tsx";
import { ProjektWerkzeugWahl } from "./ProjektWerkzeugWahl.tsx";
import { SprachAgentFest } from "./SprachAgentFest.tsx";

interface Eigenschaften {
  agent: Agent;
  /** Alle Agenten – für „Darf beauftragen“ */
  agenten: Agent[];
  modelle: ModellInfo[];
  server: McpServer[];
  /** Null, solange noch nicht geladen */
  instructions: InstructionsUebersicht | null;
  workflows: WorkflowInfo[];
  speichere: (daten: AgentDaten) => void;
  beschaeftigt: boolean;
  /** Nur beim Sprachassistenten: was er fest dazubekommt */
  sprachInfo?: SprachAgentInfo | null;
}

/** Hakt einen Eintrag an oder ab. */
function umschalten(liste: string[], wert: string, an: boolean): string[] {
  return an ? [...liste, wert] : liste.filter((w) => w !== wert);
}

export function AgentFormular({ agent, agenten, modelle, server, instructions, workflows, speichere, beschaeftigt, sprachInfo }: Eigenschaften) {
  const istSprache = agent.id === "sprache";
  const { id: _id, ...gespeichert } = agent;
  const [daten, setDaten] = useState<AgentDaten>(gespeichert);
  const geaendert = JSON.stringify(daten) !== JSON.stringify(gespeichert);
  const setze = (teil: Partial<AgentDaten>) => setDaten((bisher) => ({ ...bisher, ...teil }));

  // Zugeordnet, aber im Ordner nicht (mehr) da – z. B. umbenannt oder anderer Ordner eingetragen
  const fehlendeInstructions = instructions ? daten.instructions.filter((p) => !instructions.instructions.some((i) => i.pfad === p)) : [];
  const fehlendeSkills = instructions ? daten.skills.filter((p) => !instructions.skills.some((s) => s.pfad === p)) : [];
  // Nur Workflows mit „Start durch Agent“ sind wählbar; zugeordnete ohne diesen Haken werden angezeigt, damit man sie abwählen kann.
  const startbar = workflows.filter((w) => w.definition && startVon(w.definition).durchAgent);
  const nichtStartbar = daten.workflows.filter((id) => !startbar.some((w) => w.id === id));
  // Beauftragen: alle anderen Agenten – auch Orchestratoren, die dann weiter beauftragen (E-117)
  const andere = agenten.filter((a) => a.id !== agent.id);
  // Beauftragt der hier Angehakte auch diesen Agenten zurück, verhindert die App den Kreis beim Ausführen
  const zurueck = (a: Agent) => a.beauftragt.includes(agent.id);

  return (
    <form
      className="formular"
      onSubmit={(e) => {
        e.preventDefault();
        speichere(daten);
      }}
    >
      <label>
        Name
        <input value={daten.name} onChange={(e) => setze({ name: e.target.value })} />
      </label>

      <label>
        Beschreibung
        <span className="hinweis">Wofür der Agent da ist. So zeigt Copilot in Eclipse und VS Code ihn an (description).</span>
        <input value={daten.beschreibung} onChange={(e) => setze({ beschreibung: e.target.value })} />
      </label>

      <label>
        Auftrag
        <span className="hinweis">
          Wer der Agent ist und wie er arbeiten soll (Systemprompt). Die zugeordneten Instructions kommen dahinter
          {istSprache ? ", danach die festen Regeln (unten unter „Fest eingebaut“)." : "."}
        </span>
        <textarea className="lesbar" value={daten.auftrag} onChange={(e) => setze({ auftrag: e.target.value })} rows={8} />
      </label>

      <div className="feld">
        <span className="feld-titel">Modell bei Aufträgen</span>
        <span className="hinweis">
          {istSprache
            ? "Modell des Sprachassistenten im Gespräch."
            : "Gilt, wenn der Agent beauftragt wird: von einem anderen Agenten (Orchestrator, Sprachassistent) oder in einem Workflow. Im Chat gilt die Wahl unter dem Eingabefeld."}
        </span>
        <div className="modell-wahl im-formular">
          <ModellWahl modelle={modelle} wahl={daten.modellWahl} aendere={(modellWahl) => setze({ modellWahl })} standardText="Automatisch" />
        </div>
      </div>

      {istSprache && <SprachAgentFest info={sprachInfo ?? null} />}

      {!istSprache && (
      <fieldset className="feld">
        <legend className="feld-titel">MCP-Server</legend>
        <span className="hinweis">Nur angehakte Server bekommt der Agent. Die Regeln je Tool stehen weiter unten.</span>
        {server.length === 0 && <span className="leer">Noch keine Server eingetragen (Seite MCP-Server).</span>}
        {server.map((s) => (
          <label key={s.schluessel} className="haken">
            <input
              type="checkbox"
              checked={daten.mcpServer.includes(s.schluessel)}
              onChange={(e) => setze({ mcpServer: umschalten(daten.mcpServer, s.schluessel, e.target.checked) })}
            />
            {s.name} <code>{s.schluessel}</code>
          </label>
        ))}
      </fieldset>
      )}

      <fieldset className="feld">
        <legend className="feld-titel">Instructions</legend>
        <span className="hinweis">Werden an den Auftrag gehängt – vollständig, unabhängig von applyTo.</span>
        {instructions?.fehler && <span className="fehler-text">{instructions.fehler}</span>}
        {instructions && !instructions.fehler && instructions.instructions.length === 0 && (
          <span className="leer">Keine *.instructions.md im Ordner.</span>
        )}
        {instructions?.instructions.map((i) => (
          <label key={i.pfad} className="haken">
            <input
              type="checkbox"
              checked={daten.instructions.includes(i.pfad)}
              onChange={(e) => setze({ instructions: umschalten(daten.instructions, i.pfad, e.target.checked) })}
            />
            <code>{i.pfad}</code>
            {i.beschreibung && <span className="hinweis">{i.beschreibung}</span>}
          </label>
        ))}
        {fehlendeInstructions.map((pfad) => (
          <label key={pfad} className="haken fehlt">
            <input type="checkbox" checked onChange={() => setze({ instructions: umschalten(daten.instructions, pfad, false) })} />
            <code>{pfad}</code> <span className="fehler-text">Datei fehlt</span>
          </label>
        ))}
      </fieldset>

      {!istSprache && (
        <>
      <fieldset className="feld">
        <legend className="feld-titel">Skills</legend>
        <span className="hinweis">
          Copilot lädt einen Skill bei Bedarf. Nicht angehakte Skills sind für diesen Agenten abgeschaltet. Die Ordner angehakter Skills darf
          der Agent lesen (references/, assets/); Skripte aus scripts/ startet er mit skript_ausfuehren – die Regel dafür steht unten.
        </span>
        {instructions && !instructions.fehler && instructions.skills.length === 0 && <span className="leer">Keine Skills (Ordner mit SKILL.md).</span>}
        {instructions?.skills.map((s) => (
          <label key={s.pfad} className="haken">
            <input
              type="checkbox"
              checked={daten.skills.includes(s.pfad)}
              onChange={(e) => setze({ skills: umschalten(daten.skills, s.pfad, e.target.checked) })}
            />
            {s.name} <code>{s.pfad}</code>
            {s.beschreibung && <span className="hinweis">{s.beschreibung}</span>}
          </label>
        ))}
        {fehlendeSkills.map((pfad) => (
          <label key={pfad} className="haken fehlt">
            <input type="checkbox" checked onChange={() => setze({ skills: umschalten(daten.skills, pfad, false) })} />
            <code>{pfad}</code> <span className="fehler-text">Ordner fehlt</span>
          </label>
        ))}
      </fieldset>

      <fieldset className="feld">
        <legend className="feld-titel">Workflows</legend>
        <span className="hinweis">Diese Workflows darf der Agent über das Tool workflow_starten starten. Wählbar sind nur Workflows mit „Start durch Agent“.</span>
        {startbar.length === 0 && <span className="leer">Keine Workflows mit „Start durch Agent“.</span>}
        {startbar.map((w) => (
          <label key={w.id} className="haken">
            <input
              type="checkbox"
              checked={daten.workflows.includes(w.id)}
              onChange={(e) => setze({ workflows: umschalten(daten.workflows, w.id, e.target.checked) })}
            />
            {w.definition!.name} <code>{w.id}</code>
            {w.definition!.beschreibung && <span className="hinweis">{w.definition!.beschreibung}</span>}
          </label>
        ))}
        {nichtStartbar.map((id) => (
          <label key={id} className="haken fehlt">
            <input type="checkbox" checked onChange={() => setze({ workflows: umschalten(daten.workflows, id, false) })} />
            <code>{id}</code> <span className="fehler-text">fehlt oder ohne „Start durch Agent“</span>
          </label>
        ))}
      </fieldset>

      <ProjektWerkzeugWahl gewaehlt={daten.projektTools} aendere={(projektTools) => setze({ projektTools })} />
        </>
      )}

      <fieldset className="feld">
        <legend className="feld-titel">Darf beauftragen</legend>
        <span className="hinweis">
          {istSprache
            ? "Angehakte Agenten kann der Sprachassistent mit dem Tool agent_beauftragen direkt beauftragen – zusätzlich zum Agenten des Chats. Er wartet nicht darauf: Der Auftrag beginnt im Chat eine eigene Runde, das Ergebnis sagt er an, sobald es da ist. Freigaben erscheinen im Chat."
            : "Angehakte Agenten kann dieser Agent mit dem Tool agent_beauftragen beauftragen – dann ist er ein Orchestrator: im Chat und im Orchestrator-Baustein von Workflows. Jeder beauftragte Agent arbeitet mit seinen eigenen Tools und Regeln; seine Freigaben erscheinen im Chat bzw. im Postfach."}{" "}
          Ist ein angehakter Agent selbst Orchestrator, beauftragt er nach seiner eigenen Liste weiter. Wer in der Auftragskette schon weiter oben steht, wird
          darunter nicht noch einmal beauftragt – so entsteht kein Kreis.
        </span>
        {andere.map((a) => (
          <label key={a.id} className="haken">
            <input
              type="checkbox"
              checked={daten.beauftragt.includes(a.id)}
              onChange={(e) => setze({ beauftragt: umschalten(daten.beauftragt, a.id, e.target.checked) })}
            />
            {a.name}
            {a.beauftragt.length > 0 && (
              <span className="hinweis">
                Orchestrator – beauftragt selbst weiter{zurueck(a) ? ` (auch ${daten.name || "diesen Agenten"}; diesen Rückweg sperrt die App)` : ""}
              </span>
            )}
          </label>
        ))}
        {daten.beauftragt.length > 0 && (
          <label className="zeile-klein">
            Höchstens
            <input
              type="number"
              className="zahl-klein"
              min={1}
              max={50}
              value={daten.maxAuftraege}
              onChange={(e) => setze({ maxAuftraege: Math.round(Number(e.target.value)) })}
            />
            {istSprache ? "Aufträge je Äußerung" : "Aufträge – im Chat je Nachricht, als Beauftragter je Auftrag, im Workflow je Ausführung"}
          </label>
        )}
      </fieldset>

      <div className="knopfreihe">
        <button type="submit" className="knopf haupt" disabled={beschaeftigt || !geaendert}>
          Speichern
        </button>
        {geaendert && (
          <button type="button" className="knopf" onClick={() => setDaten(gespeichert)} disabled={beschaeftigt}>
            Verwerfen
          </button>
        )}
        {geaendert && <span className="hinweis">Ungespeicherte Änderungen. Gilt nach dem Speichern ab der nächsten Nachricht.</span>}
      </div>
    </form>
  );
}
