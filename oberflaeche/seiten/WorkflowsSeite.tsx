// Workflows-Seite: links die Workflows aus dem Workflow-Ordner, rechts der Builder des gewählten
// Workflows, seine Läufe – oder ein einzelner Lauf (Lauf-Ansicht), z. B. nach dem Sprung aus Chat oder
// Postfach. Dateien aus früheren Versionen stehen gekennzeichnet in der Liste und lassen sich löschen.
import { useCallback, useEffect, useRef, useState } from "react";
import type { BuilderUmgebung, WorkflowInfo, WorkflowLauf } from "../../gemeinsam/workflow/typen.ts";
import * as api from "../api.ts";
import { Builder } from "../komponenten/workflow/Builder.tsx";
import { LaufAnsicht } from "../komponenten/workflow/LaufAnsicht.tsx";
import { startVon } from "../../gemeinsam/workflow/pruefen.ts";
import { ausloeserText, dauerText, laufStatusText } from "../komponenten/workflow/texte.ts";
import { useUebersicht } from "../live/useUebersicht.ts";
import { creditText } from "../verbrauch-text.ts";

interface Eigenschaften {
  laufNr: number | null;
  waehleLauf: (nr: number | null) => void;
  zeigeChat: (aufgabeId: string) => void;
}

const leereUmgebung: BuilderUmgebung = { agenten: [] };

export function WorkflowsSeite({ laufNr, waehleLauf, zeigeChat }: Eigenschaften) {
  const [workflows, setWorkflows] = useState<WorkflowInfo[]>([]);
  const [ordner, setOrdner] = useState("");
  const [umgebung, setUmgebung] = useState<BuilderUmgebung>(leereUmgebung);
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [ansicht, setAnsicht] = useState<"builder" | "laeufe">("builder");
  const [fehler, setFehler] = useState<string | null>(null);
  // Im Builder braucht die Fläche den Platz: die Liste klappt ein und lässt sich wieder öffnen
  const [listeOffen, setListeOffen] = useState(true);
  const ungespeichert = useRef(false);
  const meldeUngespeichert = useCallback((ja: boolean) => {
    ungespeichert.current = ja;
  }, []);

  const ladeListe = useCallback(() => {
    api
      .holeWorkflows()
      .then(({ ordner, workflows }) => {
        setOrdner(ordner);
        setWorkflows(workflows);
      })
      .catch((e) => setFehler(e.message));
  }, []);
  const ladeUmgebung = useCallback(() => {
    api.holeBuilderUmgebung().then(setUmgebung).catch((e) => setFehler(e.message));
  }, []);
  useEffect(() => {
    ladeListe();
    ladeUmgebung();
  }, [ladeListe, ladeUmgebung]);
  useUebersicht("workflows", ladeListe);
  // Ungespeicherte Änderungen nicht beim Schließen des Fensters verlieren
  useEffect(() => {
    const warne = (e: BeforeUnloadEvent) => {
      if (ungespeichert.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warne);
    return () => window.removeEventListener("beforeunload", warne);
  }, []);

  const darfWechseln = () => !ungespeichert.current || confirm("Ungespeicherte Änderungen verwerfen?");
  const aktuell = workflows.find((w) => w.id === gewaehlt) ?? null;

  function waehle(id: string | null, neueAnsicht: typeof ansicht = "builder") {
    if (!darfWechseln()) return;
    ungespeichert.current = false;
    setGewaehlt(id);
    setAnsicht(neueAnsicht);
    setListeOffen(!id || neueAnsicht !== "builder");
    setFehler(null);
    waehleLauf(null);
    if (id) ladeUmgebung();
  }

  const neu = async (kopieVon?: string) => {
    const name = prompt(kopieVon ? "Name der Kopie:" : "Name des neuen Workflows:")?.trim();
    if (!name) return;
    try {
      const { id } = await api.legeWorkflowAn(name, kopieVon);
      ladeListe();
      waehle(id);
    } catch (e) {
      setFehler((e as Error).message);
    }
  };

  const loesche = async () => {
    if (!aktuell || !confirm(`Workflow „${aktuell.definition?.name ?? aktuell.id}“ löschen? Die Datei wird entfernt; bisherige Läufe bleiben sichtbar.`)) return;
    try {
      await api.loescheWorkflow(aktuell.id);
      ungespeichert.current = false;
      setGewaehlt(null);
      ladeListe();
    } catch (e) {
      setFehler((e as Error).message);
    }
  };

  const zeigeLauf = (nr: number) => {
    if (!darfWechseln()) return;
    ungespeichert.current = false;
    waehleLauf(nr);
  };

  return (
    <div className="zweispaltig">
      {(listeOffen || !aktuell || laufNr !== null || ansicht !== "builder") && <aside className="seiten-liste workflow-liste">
        <button className="knopf haupt" onClick={() => void neu()}>
          Neuer Workflow
        </button>
        {workflows.length === 0 && <p className="leer">Noch keine Workflows.</p>}
        {workflows.map((w) => {
          const kaputt = !w.inkompatibel && (w.fehler !== null || w.befunde.some((b) => b.schwere === "fehler"));
          return (
            <button key={w.id} className={w.id === gewaehlt && laufNr === null ? "listen-eintrag aktiv" : "listen-eintrag"} onClick={() => waehle(w.id)}>
              <span className="chat-titel">{w.definition?.name ?? w.id}</span>
              {kaputt && <span className="fehler-punkt" title={w.fehler ?? "Noch nicht lauffähig – Befunde im Builder"} />}
              {w.inkompatibel && (
                <span className="status-marke wartet" title={w.fehler ?? ""}>
                  nicht kompatibel
                </span>
              )}
              {w.definition && !w.definition.aktiv && <span className="status-marke">inaktiv</span>}
              {w.definition && startVon(w.definition).zeitplan && w.definition.aktiv && (
                <span className="status-marke" title="Zeitgesteuert">
                  ⏱
                </span>
              )}
              {w.letzterLauf && (w.letzterLauf.status === "laeuft" || w.letzterLauf.status === "wartet") && (
                <span className={`status-marke ${w.letzterLauf.status === "wartet" ? "wartet" : "eingereiht"}`}>{laufStatusText[w.letzterLauf.status]}</span>
              )}
            </button>
          );
        })}
        <div className="listen-titel">Übersicht</div>
        <button className={!gewaehlt && laufNr === null ? "listen-eintrag aktiv" : "listen-eintrag"} onClick={() => waehle(null)}>
          Letzte Läufe
        </button>
        {ordner && <p className="hinweis ordner-hinweis">Ordner: {ordner}</p>}
      </aside>}

      {laufNr !== null ? (
        <LaufAnsicht key={laufNr} nr={laufNr} umgebung={umgebung} zurueck={() => waehleLauf(null)} zeigeChat={zeigeChat} zeigeLauf={zeigeLauf} />
      ) : aktuell?.inkompatibel ? (
        <section className="detail">
          {fehler && <div className="fehlerleiste">{fehler}</div>}
          <h2>{aktuell.id}.workflow.json</h2>
          <div className="warnleiste-klein">{aktuell.fehler}</div>
          <p className="hinweis">
            Die Datei bleibt unverändert im Workflow-Ordner liegen ({ordner}). Bisherige Läufe bleiben unter „Letzte Läufe“ lesbar. Löschen entfernt nur die Datei.
          </p>
          <div className="knopfreihe">
            <button className="knopf" onClick={() => void loesche()}>
              Datei löschen
            </button>
          </div>
        </section>
      ) : aktuell ? (
        <section className="builder-seite">
          <div className="reiter">
            {ansicht === "builder" && (
              <button className="knopf-klein liste-knopf" onClick={() => setListeOffen(!listeOffen)} title="Liste der Workflows ein- oder ausblenden">
                {listeOffen ? "◀ Liste" : "▶ Workflows"}
              </button>
            )}
            <button className={ansicht === "builder" ? "reiter-knopf aktiv" : "reiter-knopf"} onClick={() => setAnsicht("builder")}>
              Builder
            </button>
            <button className={ansicht === "laeufe" ? "reiter-knopf aktiv" : "reiter-knopf"} onClick={() => darfWechseln() && setAnsicht("laeufe")}>
              Ausführungen
            </button>
            <span className="leiste-luecke" />
            <code className="hinweis">{aktuell.id}.workflow.json</code>
            <button className="knopf-klein" onClick={() => void neu(aktuell.id)}>
              Duplizieren
            </button>
            <button className="knopf-klein" onClick={() => void loesche()}>
              Löschen
            </button>
          </div>
          {fehler && <div className="fehlerleiste">{fehler}</div>}
          {aktuell.fehler && <div className="fehlerleiste">{aktuell.fehler}</div>}
          {ansicht === "builder" && aktuell.definition && (
            <Builder
              key={aktuell.id}
              workflowId={aktuell.id}
              gespeichert={aktuell.definition}
              umgebung={umgebung}
              nachSpeichern={() => {
                ladeListe();
                ladeUmgebung();
              }}
              zeigeLauf={zeigeLauf}
              meldeUngespeichert={meldeUngespeichert}
            />
          )}
          {ansicht === "laeufe" && (
            <div className="detail">
              <LaufListe workflowId={aktuell.id} waehleLauf={zeigeLauf} />
            </div>
          )}
        </section>
      ) : (
        <section className="detail">
          {fehler && <div className="fehlerleiste">{fehler}</div>}
          <h2>Workflows</h2>
          <p className="hinweis">
            Ein Workflow besteht aus höchstens fünf Bausteinen: Start, Input, Agent, Orchestrator und Output. Du beschreibst das Ziel – die Agenten erledigen
            die Arbeit mit ihren eigenen Tools, ein Orchestrator organisiert mehrere Agenten selbst, und Freigaben entscheidest weiterhin du. Ein Agent oder
            Orchestrator kann auch für jedes Element einer Liste einzeln laufen (Stapel). Links einen Workflow wählen oder neu anlegen.
          </p>
          <h3>Letzte Läufe</h3>
          <LaufListe waehleLauf={zeigeLauf} />
        </section>
      )}
    </div>
  );
}

/** Läufe eines Workflows bzw. (ohne workflowId) die letzten Läufe aller Workflows */
function LaufListe({ workflowId, waehleLauf }: { workflowId?: string; waehleLauf: (nr: number) => void }) {
  const [laeufe, setLaeufe] = useState<WorkflowLauf[]>([]);
  const lade = useCallback(() => {
    (workflowId ? api.holeLaeufeDesWorkflows(workflowId) : api.holeAlleLaeufe()).then(setLaeufe).catch(() => {});
  }, [workflowId]);
  useEffect(lade, [lade]);
  useUebersicht("workflows", lade);

  if (laeufe.length === 0) return <p className="leer">Noch keine Läufe.</p>;
  return (
    <table className="tabelle">
      <thead>
        <tr>
          <th>Lauf</th>
          {!workflowId && <th>Workflow</th>}
          <th>Status</th>
          <th>Start</th>
          <th>Gestartet</th>
          <th>Dauer</th>
          <th className="zahl">Verbrauch</th>
        </tr>
      </thead>
      <tbody>
        {laeufe.map((lauf) => (
          <tr key={lauf.nr} className="klickbar" onClick={() => waehleLauf(lauf.nr)}>
            <td>#{lauf.nr}</td>
            {!workflowId && <td>{lauf.workflowName}</td>}
            <td>
              <span className={`lauf-status ${lauf.status}`}>{laufStatusText[lauf.status]}</span>
              {lauf.probelauf && <span className="lauf-status probelauf">Probelauf</span>}
              {lauf.aktuellerSchritt && <span className="hinweis"> {lauf.aktuellerSchritt}</span>}
            </td>
            <td>{ausloeserText(lauf.ausloeser)}</td>
            <td>{new Date(lauf.gestartetAm).toLocaleString("de-DE")}</td>
            <td>{dauerText(lauf.gestartetAm, lauf.beendetAm)}</td>
            <td className="zahl">{lauf.verbrauch.aufrufe > 0 ? creditText(lauf.verbrauch) : "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
