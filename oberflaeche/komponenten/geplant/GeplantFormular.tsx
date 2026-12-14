// Geplante Aufgabe anlegen oder bearbeiten: Name, Prompt, Agent, Projekt, gesperrte Tools, Modell, Zeitplan, aktiv.
// Erklärungen nur im Tooltip (E-156). Aufklappbar steht, was die App dem Agenten mit dem Prompt mitschickt (E-114).
import { useState } from "react";
import type { GeplanteAufgabe, GeplanteAufgabeDaten } from "../../../gemeinsam/geplant.ts";
import { geplantHinweis } from "../../../gemeinsam/geplant.ts";
import type { Projekt } from "../../../gemeinsam/projekt.ts";
import type { Agent, ModellInfo } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";
import { ModellWahl } from "../ModellWahl.tsx";
import { ZeitplanFelder } from "../ZeitplanFelder.tsx";
import { Zeichen } from "../Zeichen.tsx";
import { ToolSperre } from "./ToolSperre.tsx";

interface Eigenschaften {
  /** Null = neue Aufgabe */
  vorher: GeplanteAufgabe | null;
  /** Ohne den Sprachassistenten – er redet nur */
  agenten: Agent[];
  modelle: ModellInfo[];
  projekte: Projekt[];
  gespeichert: (aufgabe: GeplanteAufgabe) => void;
  abbrechen: () => void;
}

function neueDaten(agenten: Agent[]): GeplanteAufgabeDaten {
  const agent = agenten.find((a) => a.id === "standard") ?? agenten[0];
  return {
    name: "",
    prompt: "",
    agentId: agent?.id ?? "standard",
    // Wie bei Aufträgen: zunächst das Modell des Agenten
    modellWahl: agent?.modellWahl ?? { modell: "", denkaufwand: "", kontext: "standard" },
    projektId: null,
    zeitplan: { art: "uhrzeit", uhrzeit: "08:00", wochentage: [1, 2, 3, 4, 5] },
    gesperrteTools: [],
    aktiv: true,
  };
}

/** Was beim Zeitplan gilt – im Tooltip statt als Text unter den Feldern */
const zeitplanTitel = "Nur solange die App läuft. Verpasste Zeitpunkte werden nicht nachgeholt. Läuft oder wartet der letzte Lauf noch, entfällt der nächste Start. Einmalige Aufgaben sind nach dem Lauf pausiert.";

export function GeplantFormular({ vorher, agenten, modelle, projekte, gespeichert, abbrechen }: Eigenschaften) {
  const [daten, setDaten] = useState<GeplanteAufgabeDaten>(() => (vorher ? { ...vorher } : neueDaten(agenten)));
  const [fehler, setFehler] = useState<string | null>(null);
  const [speichert, setSpeichert] = useState(false);
  const setze = (teil: Partial<GeplanteAufgabeDaten>) => setDaten((d) => ({ ...d, ...teil }));

  async function speichere() {
    setFehler(null);
    setSpeichert(true);
    try {
      gespeichert(vorher ? await api.aendereGeplante(vorher.id, daten) : await api.legeGeplanteAn(daten));
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setSpeichert(false);
    }
  }

  return (
    <div className="formular">
      <header className="geplant-kopf">
        <button className="knopf-symbol gross" onClick={abbrechen} disabled={speichert} title="Abbrechen" aria-label="Abbrechen">
          <Zeichen name="pfeilLinks" groesse={16} />
        </button>
        <h2>{vorher ? vorher.name : "Neue Aufgabe"}</h2>
      </header>
      {fehler && <div className="fehlerleiste">{fehler}</div>}

      <label>
        Name
        <input value={daten.name} onChange={(e) => setze({ name: e.target.value })} placeholder="Morgen-Check Transporte" maxLength={80} autoFocus={!vorher} />
      </label>

      <label>
        Prompt
        <textarea
          className="lesbar"
          rows={7}
          value={daten.prompt}
          onChange={(e) => setze({ prompt: e.target.value })}
          placeholder="Was der Agent bei jedem Lauf tun soll"
        />
      </label>

      <div className="formular-zeile">
        <label title="Mit seinen Tools, Regeln, Skills und Instructions">
          Agent
          <select value={daten.agentId} onChange={(e) => setze({ agentId: e.target.value, gesperrteTools: [] })}>
            {!agenten.some((a) => a.id === daten.agentId) && <option value={daten.agentId}>{daten.agentId} (gibt es nicht mehr)</option>}
            {agenten.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label title="Im Projekt kennt der Agent dessen Gedächtnis">
          Projekt
          <select value={daten.projektId ?? ""} onChange={(e) => setze({ projektId: e.target.value || null })}>
            <option value="">Ohne Projekt</option>
            {projekte.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <ToolSperre
        key={daten.agentId}
        agent={agenten.find((a) => a.id === daten.agentId)}
        gesperrt={daten.gesperrteTools}
        setze={(gesperrteTools) => setze({ gesperrteTools })}
      />

      <div className="modell-wahl im-formular">
        <ModellWahl modelle={modelle} wahl={daten.modellWahl} aendere={(modellWahl) => setze({ modellWahl })} standardText="Automatisch" />
      </div>

      <fieldset className="feld">
        <legend className="feld-titel">Zeitplan</legend>
        <div className="geplant-zeitplan" title={zeitplanTitel}>
          <ZeitplanFelder
            einmalig
            klasse="zeitplan ohne-einzug"
            plan={daten.zeitplan}
            setze={(zeitplan) => setze({ zeitplan, ...(zeitplan.art === "einmalig" && daten.zeitplan.art !== "einmalig" ? { aktiv: true } : {}) })}
          />
          <label className="haken-zeile" title="Pausiert startet nichts nach Zeitplan – „Ausführen“ geht trotzdem">
            <input type="checkbox" checked={daten.aktiv} onChange={(e) => setze({ aktiv: e.target.checked })} /> Aktiv
          </label>
        </div>
      </fieldset>

      <details className="erweitert">
        <summary>Mitgeschickter Hinweis</summary>
        <pre className="mitgeschickt-vorschau">{`[Hinweis der App: ${geplantHinweis(daten.name.trim() || "…")}]`}</pre>
      </details>

      <div className="knopfreihe">
        <button className="knopf haupt" onClick={() => void speichere()} disabled={speichert}>
          {speichert ? "Speichert …" : "Speichern"}
        </button>
        <button className="knopf" onClick={abbrechen} disabled={speichert}>
          Abbrechen
        </button>
      </div>
    </div>
  );
}
