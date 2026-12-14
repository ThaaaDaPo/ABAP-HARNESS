// Geplante Aufgabe anlegen oder bearbeiten: Name, Prompt, Agent, gesperrte Tools, Modell, Projekt, Zeitplan, aktiv.
// Unten steht, was die App dem Agenten mit dem Prompt mitschickt (E-114).
import { useState } from "react";
import type { GeplanteAufgabe, GeplanteAufgabeDaten } from "../../../gemeinsam/geplant.ts";
import { geplantHinweis } from "../../../gemeinsam/geplant.ts";
import type { Projekt } from "../../../gemeinsam/projekt.ts";
import type { Agent, ModellInfo } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";
import { ModellWahl } from "../ModellWahl.tsx";
import { ZeitplanFelder } from "../ZeitplanFelder.tsx";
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
      <h2>{vorher ? "Geplante Aufgabe bearbeiten" : "Neue geplante Aufgabe"}</h2>
      {fehler && <div className="fehlerleiste">{fehler}</div>}

      <label>
        Name
        <input value={daten.name} onChange={(e) => setze({ name: e.target.value })} placeholder="z. B. Morgen-Check Transporte" maxLength={80} autoFocus={!vorher} />
      </label>

      <label>
        Prompt
        <textarea
          className="lesbar"
          rows={7}
          value={daten.prompt}
          onChange={(e) => setze({ prompt: e.target.value })}
          placeholder="Was der Agent bei jeder Ausführung tun soll – so, wie du es im Chat schreiben würdest."
        />
      </label>

      <div className="formular-zeile">
        <label>
          Agent
          <select value={daten.agentId} onChange={(e) => setze({ agentId: e.target.value, gesperrteTools: [] })}>
            {!agenten.some((a) => a.id === daten.agentId) && <option value={daten.agentId}>{daten.agentId} (gibt es nicht mehr)</option>}
            {agenten.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <span className="hinweis">Mit seinen Tools, Regeln, Skills und Instructions.</span>
        </label>
        <label>
          Projekt
          <select value={daten.projektId ?? ""} onChange={(e) => setze({ projektId: e.target.value || null })}>
            <option value="">Ohne Projekt</option>
            {projekte.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <span className="hinweis">Im Projekt kennt der Agent dessen Gedächtnis.</span>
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
        <ZeitplanFelder
          einmalig
          klasse="zeitplan ohne-einzug"
          plan={daten.zeitplan}
          setze={(zeitplan) => setze({ zeitplan, ...(zeitplan.art === "einmalig" && daten.zeitplan.art !== "einmalig" ? { aktiv: true } : {}) })}
        />
        <span className="hinweis">
          Nur solange die App läuft. Verpasste Zeitpunkte werden nicht nachgeholt. Läuft oder wartet der letzte Lauf noch, entfällt der nächste Start.
          {daten.zeitplan.art === "einmalig" && " Nach dem Lauf ist die Aufgabe pausiert."}
        </span>
        <label className="haken-zeile">
          <input type="checkbox" checked={daten.aktiv} onChange={(e) => setze({ aktiv: e.target.checked })} /> Aktiv
          <span className="hinweis"> – pausiert startet nichts nach Zeitplan, „Jetzt ausführen“ geht trotzdem</span>
        </label>
      </fieldset>

      <details className="erweitert">
        <summary>Was die App dem Agenten mit dem Prompt mitschickt</summary>
        <pre className="mitgeschickt-vorschau">{`[Hinweis der App: ${geplantHinweis(daten.name.trim() || "…")}]`}</pre>
        <p className="hinweis">
          Freigaben und Rückfragen eines Laufs warten im Postfach. Lehnst du dort ab, macht der Agent ohne diesen Schritt weiter.
        </p>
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
