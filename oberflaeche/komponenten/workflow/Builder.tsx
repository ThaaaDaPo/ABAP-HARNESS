// Der Workflow-Builder: links die fünf Bausteine, in der Mitte die Fläche, rechts das Eigenschaften-
// Panel (Workflow oder gewählter Baustein). Oben Speichern, Prüfen, Aufräumen, Ausführen; unten der
// Live-Stand eines gestarteten Laufs, dessen Status auch an den Bausteinen steht.
// Geprüft wird laufend mit derselben Funktion, die der Server vor jedem Lauf benutzt.
import { ReactFlowProvider } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { bausteine } from "../../../gemeinsam/workflow/bausteine.ts";
import { knotenMitId, neueKantenId, neueKnotenId, verbindungsProblem } from "../../../gemeinsam/workflow/graph.ts";
import { eingabeFelder, pruefeWorkflow } from "../../../gemeinsam/workflow/pruefen.ts";
import type { BuilderUmgebung, Knoten, KnotenTyp, LaufMitSchritten, WorkflowDefinition } from "../../../gemeinsam/workflow/typen.ts";
import * as api from "../../api.ts";
import { useUebersicht } from "../../live/useUebersicht.ts";
import { ordneAn } from "./anordnen.ts";
import { BuilderKontext, type BuilderWerkzeug } from "./BuilderKontext.tsx";
import { Katalog } from "./Katalog.tsx";
import { KnotenEigenschaften } from "./KnotenEigenschaften.tsx";
import { statusAusSchritten } from "./laufStatus.ts";
import { Leinwand } from "./leinwand/Leinwand.tsx";
import { StartFormular } from "./StartFormular.tsx";
import { dauerText, laufStatusText } from "./texte.ts";
import { WorkflowEigenschaften } from "./WorkflowEigenschaften.tsx";

interface Eigenschaften {
  workflowId: string;
  gespeichert: WorkflowDefinition;
  umgebung: BuilderUmgebung;
  /** Nach dem Speichern: Liste neu laden */
  nachSpeichern: () => void;
  zeigeLauf: (nr: number) => void;
  meldeUngespeichert: (ja: boolean) => void;
}

export function Builder({ workflowId, gespeichert, umgebung, nachSpeichern, zeigeLauf, meldeUngespeichert }: Eigenschaften) {
  const [definition, setDefinition] = useState(gespeichert);
  const [stand, setStand] = useState(() => JSON.stringify(gespeichert));
  const [auswahl, setAuswahl] = useState<string | null>(null);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  /** Startformular offen – mit Probelauf vorgewählt oder nicht */
  const [startOffen, setStartOffen] = useState<{ probelauf: boolean } | null>(null);
  const [befundeOffen, setBefundeOffen] = useState(false);
  const [laufNr, setLaufNr] = useState<number | null>(null);
  const [lauf, setLauf] = useState<LaufMitSchritten | null>(null);

  const ungespeichert = JSON.stringify(definition) !== stand;
  useEffect(() => meldeUngespeichert(ungespeichert), [ungespeichert, meldeUngespeichert]);
  useEffect(() => {
    if (!meldung) return;
    const uhr = setTimeout(() => setMeldung(null), 5000);
    return () => clearTimeout(uhr);
  }, [meldung]);

  // Live-Stand des gestarteten Laufs
  const ladeLauf = useCallback(() => {
    if (laufNr !== null) api.holeLauf(laufNr).then(setLauf).catch(() => {});
  }, [laufNr]);
  useEffect(ladeLauf, [ladeLauf]);
  useUebersicht("workflows", ladeLauf);

  const befunde = useMemo(() => pruefeWorkflow(definition, umgebung), [definition, umgebung]);
  const fehlerZahl = befunde.filter((b) => b.schwere === "fehler").length;
  const status = useMemo(() => (lauf ? statusAusSchritten(lauf.schritte) : undefined), [lauf]);

  const aendere = useCallback((aenderung: (d: WorkflowDefinition) => WorkflowDefinition) => setDefinition(aenderung), []);
  const werkzeug: BuilderWerkzeug = useMemo(
    () => ({ definition, umgebung, aendere, aendereKnoten: (id, aenderung) => aendere((d) => ({ ...d, knoten: d.knoten.map((k) => (k.id === id ? aenderung(k) : k)) })) }),
    [definition, umgebung, aendere],
  );

  const speichere = async (): Promise<boolean> => {
    setBeschaeftigt(true);
    setFehler(null);
    try {
      const neu = await api.speichereWorkflow(workflowId, definition);
      setDefinition(neu);
      setStand(JSON.stringify(neu));
      nachSpeichern();
      setMeldung("Gespeichert.");
      return true;
    } catch (f) {
      setFehler((f as Error).message);
      return false;
    } finally {
      setBeschaeftigt(false);
    }
  };

  // Strg+S speichert
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        if (ungespeichert) void speichere();
      }
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  });

  /** Ohne Eingaben und ohne Probelauf startet er sofort, sonst kommt erst das Startformular. */
  const ausfuehren = async (eingaben?: Record<string, unknown>, probelauf = false) => {
    if (ungespeichert && !(await speichere())) return;
    if (eingaben === undefined && (probelauf || eingabeFelder(definition).length > 0)) return setStartOffen({ probelauf });
    setBeschaeftigt(true);
    setFehler(null);
    try {
      const neu = await api.starteWorkflow(workflowId, eingaben ?? {}, probelauf);
      setStartOffen(null);
      setLauf(null);
      setLaufNr(neu.nr);
    } catch (f) {
      setFehler((f as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  };

  /** Neuer Baustein aus dem Katalog – an der Ablagestelle oder hinter dem gewählten, dann verbunden */
  const fuegeHinzu = (typ: KnotenTyp, punkt?: { x: number; y: number }) => {
    if (typ === "input" && definition.knoten.some((k) => k.typ === "input")) return setMeldung("Es gibt schon einen Input – er kann beliebig viele Felder haben.");
    const id = neueKnotenId(definition, typ);
    const vorher = auswahl ? knotenMitId(definition, auswahl) : undefined;
    const position = punkt
      ? { x: Math.round(punkt.x - 110), y: Math.round(punkt.y - 30) }
      : vorher
        ? { x: vorher.position.x + 300, y: vorher.position.y }
        : { x: 300 * definition.knoten.length, y: 0 };
    let konfiguration = bausteine[typ].standard();
    // Output: Quelle ist sinnvollerweise der Baustein davor
    if (typ === "output" && vorher && (vorher.typ === "agent" || vorher.typ === "orchestrator" || vorher.typ === "input")) konfiguration = { ...(konfiguration as object), quelle: vorher.id } as Knoten["konfiguration"];
    const neu = { id, typ, name: bausteine[typ].titel, position, konfiguration } as Knoten;
    aendere((d) => {
      const mit = { ...d, knoten: [...d.knoten, neu] };
      if (!punkt && vorher && verbindungsProblem(mit, vorher.id, id) === null) mit.kanten = [...d.kanten, { id: neueKantenId(d), von: vorher.id, nach: id }];
      return mit;
    });
    setAuswahl(id);
  };

  const gewaehlt = auswahl ? knotenMitId(definition, auswahl) : undefined;

  const dupliziere = () => {
    if (!gewaehlt || gewaehlt.typ === "start" || gewaehlt.typ === "input") return setMeldung("Start und Input gibt es je Workflow nur einmal.");
    const id = neueKnotenId(definition, gewaehlt.typ);
    const kopie = { ...structuredClone(gewaehlt), id, name: `${gewaehlt.name} (Kopie)`, position: { x: gewaehlt.position.x + 40, y: gewaehlt.position.y + 60 } };
    aendere((d) => ({ ...d, knoten: [...d.knoten, kopie] }));
    setAuswahl(id);
  };

  const loesche = () => {
    if (!gewaehlt || gewaehlt.typ === "start") return;
    aendere((d) => ({ ...d, knoten: d.knoten.filter((k) => k.id !== gewaehlt.id), kanten: d.kanten.filter((k) => k.von !== gewaehlt.id && k.nach !== gewaehlt.id) }));
    setAuswahl(null);
  };

  return (
    <BuilderKontext.Provider value={werkzeug}>
      <div className="builder">
        <div className="builder-leiste">
          <strong className="builder-titel">{definition.name || workflowId}</strong>
          {ungespeichert && <span className="status-marke wartet">ungespeichert</span>}
          <button className={`pruef-knopf ${fehlerZahl > 0 ? "fehler" : befunde.length > 0 ? "warnung" : "ok"}`} onClick={() => setBefundeOffen(!befundeOffen)}>
            {fehlerZahl > 0 ? `${fehlerZahl} Fehler` : "Lauffähig"}
            {befunde.length - fehlerZahl > 0 && ` · ${befunde.length - fehlerZahl} Hinweis(e)`}
          </button>
          <span className="leiste-luecke" />
          <button className="knopf" onClick={() => aendere(ordneAn)} title="Bausteine automatisch anordnen">
            Aufräumen
          </button>
          <button className="knopf" disabled={!ungespeichert || beschaeftigt} onClick={() => confirm("Alle ungespeicherten Änderungen verwerfen?") && setDefinition(JSON.parse(stand))}>
            Verwerfen
          </button>
          <button className="knopf" disabled={!ungespeichert || beschaeftigt} onClick={() => void speichere()} title="Strg+S">
            Speichern
          </button>
          <button className="knopf haupt" disabled={beschaeftigt || fehlerZahl > 0} onClick={() => void ausfuehren()} title={fehlerZahl > 0 ? "Erst die Fehler beheben" : "Speichern und ausführen"}>
            Ausführen
          </button>
          <button
            className="knopf"
            disabled={beschaeftigt || fehlerZahl > 0}
            onClick={() => void ausfuehren(undefined, true)}
            title="Ausführen, aber jedes verändernde Tool braucht deine Freigabe – egal, welche Regeln die Agenten haben"
          >
            Probelauf
          </button>
        </div>
        {fehler && <div className="fehlerleiste">{fehler}</div>}
        {meldung && <div className="meldeleiste">{meldung}</div>}
        {befundeOffen && (
          <div className="befund-liste">
            {befunde.length === 0 && <span className="hinweis">Keine Befunde – der Workflow ist lauffähig.</span>}
            {befunde.map((b, i) => (
              <button key={i} className={`befund ${b.schwere}`} onClick={() => setAuswahl(b.knoten ?? null)}>
                <strong>{b.knoten ? (knotenMitId(definition, b.knoten)?.name ?? b.knoten) : "Workflow"}:</strong> {b.text}
              </button>
            ))}
          </div>
        )}
        {startOffen && (
          <StartFormular
            definition={definition}
            probelauf={startOffen.probelauf}
            starte={(e, probelauf) => void ausfuehren(e, probelauf)}
            schliesse={() => setStartOffen(null)}
            beschaeftigt={beschaeftigt}
          />
        )}

        <div className="builder-mitte">
          <Katalog definition={definition} fuegeHinzu={(typ) => fuegeHinzu(typ)} />
          <ReactFlowProvider>
            <Leinwand
              definition={definition}
              umgebung={umgebung}
              befunde={befunde}
              status={status}
              auswahl={auswahl}
              waehle={setAuswahl}
              aendere={aendere}
              legeAb={(typ, punkt) => fuegeHinzu(typ, punkt)}
              melde={setMeldung}
            />
          </ReactFlowProvider>
          <aside className="eigenschaften">
            {gewaehlt ? (
              <KnotenEigenschaften key={gewaehlt.id} knoten={gewaehlt} befunde={befunde.filter((b) => b.knoten === gewaehlt.id)} dupliziere={dupliziere} loesche={loesche} />
            ) : (
              <WorkflowEigenschaften />
            )}
          </aside>
        </div>

        {lauf && (
          <div className={`lauf-leiste ${lauf.lauf.status}`}>
            <span className={`lauf-status ${lauf.lauf.status}`}>{laufStatusText[lauf.lauf.status]}</span>
            <span>Lauf #{lauf.lauf.nr}</span>
            <span className="hinweis">{dauerText(lauf.lauf.gestartetAm, lauf.lauf.beendetAm)}</span>
            {lauf.lauf.aktuellerSchritt && <span className="hinweis">Gerade: {lauf.lauf.aktuellerSchritt}</span>}
            {lauf.lauf.fehler && <span className="fehler-text">{lauf.lauf.fehler}</span>}
            <span className="leiste-luecke" />
            {(lauf.lauf.status === "laeuft" || lauf.lauf.status === "wartet") && (
              <button className="knopf-klein" onClick={() => confirm("Lauf abbrechen?") && api.brecheLaufAb(lauf.lauf.nr).catch((f) => setFehler(f.message))}>
                Abbrechen
              </button>
            )}
            <button className="knopf-klein" onClick={() => zeigeLauf(lauf.lauf.nr)}>
              {lauf.lauf.status === "wartet" ? "Freigaben ansehen" : "Details"}
            </button>
            <button
              className="knopf-klein"
              onClick={() => {
                setLaufNr(null);
                setLauf(null);
              }}
            >
              Ausblenden
            </button>
          </div>
        )}
      </div>
    </BuilderKontext.Provider>
  );
}
