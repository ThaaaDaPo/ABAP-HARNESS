// Eine geplante Aufgabe: zurück zur Liste, Kopf mit Knöpfen, Zeitplan, Agent, gesperrte Tools und Prompt,
// darunter alle Läufe, neueste oben. Was hier angezeigt wird, gilt als gesehen: Beendete Läufe verlieren ihren
// „neu“-Vermerk in der Liste. Auf dieser Seite bleiben sie markiert, bis du sie verlässt.
import { useCallback, useEffect, useState } from "react";
import type { GeplanteAufgabe, GeplanterLauf } from "../../../gemeinsam/geplant.ts";
import type { Projekt } from "../../../gemeinsam/projekt.ts";
import * as api from "../../api.ts";
import { useGebuendelt } from "../../live/useGebuendelt.ts";
import { useUebersicht } from "../../live/useUebersicht.ts";
import { Markdown } from "../Markdown.tsx";
import { Zeichen } from "../Zeichen.tsx";
import { LaufKarte } from "./LaufKarte.tsx";
import { standKlasse, standText, toolName, zeitplanText, zeitText } from "./texte.ts";

/** So viele Läufe zeigt die Liste zuerst; „Ältere zeigen“ holt jeweils so viele dazu */
const schritt = 30;

interface Eigenschaften {
  aufgabe: GeplanteAufgabe;
  agentName: string;
  modellName: string;
  projekt: Projekt | null;
  zurueck: () => void;
  bearbeiten: () => void;
  geaendert: () => void;
  geloescht: () => void;
  oeffne: (laufId: string) => void;
  zeigePostfach: () => void;
  zeigeProjekt: (id: string) => void;
}

export function AufgabeUebersicht({ aufgabe: g, agentName, modellName, projekt, zurueck, bearbeiten, geaendert, geloescht, oeffne, zeigePostfach, zeigeProjekt }: Eigenschaften) {
  const [laeufe, setLaeufe] = useState<GeplanterLauf[]>([]);
  const [anzahl, setAnzahl] = useState(schritt);
  const [fehler, setFehler] = useState<string | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  /** Läufe, die beim Ansehen neu waren – sie bleiben hier markiert, auch wenn der Server sie schon als gesehen führt */
  const [neuBeimAnsehen, setNeuBeimAnsehen] = useState<Set<string>>(new Set());

  const ladeLaeufe = useCallback(() => {
    api
      .holeGeplanteLaeufe(g.id, anzahl)
      .then((geladen) => {
        setLaeufe(geladen);
        const neue = geladen.filter((l) => l.neu).map((l) => l.aufgabeId);
        if (neue.length === 0) return;
        setNeuBeimAnsehen((vorher) => new Set([...vorher, ...neue]));
        // Du siehst sie gerade – in der Liste und in der Navigation zählen sie nicht mehr
        api.markiereGeplanteGesehen(g.id).catch(() => {});
      })
      .catch((e: Error) => setFehler(e.message));
  }, [g.id, anzahl]);
  useEffect(ladeLaeufe, [ladeLaeufe]);
  const ladeGebuendelt = useGebuendelt(ladeLaeufe, 500);
  useUebersicht("geplant", (ereignis) => {
    if (!ereignis || ereignis.bereich !== "geplant" || !ereignis.id || ereignis.id === g.id) ladeGebuendelt();
  });

  async function tue(aktion: () => Promise<unknown>) {
    setFehler(null);
    setBeschaeftigt(true);
    try {
      await aktion();
      geaendert();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  async function loesche() {
    const mehr = g.anzahlLaeufe > 0 ? ` Mit ihr gehen ${g.anzahlLaeufe} Lauf/Läufe samt Verlauf verloren.` : "";
    if (!confirm(`Geplante Aufgabe „${g.name}“ löschen?${mehr}`)) return;
    await tue(() => api.loescheGeplante(g.id));
    geloescht();
  }

  async function loescheLauf(lauf: GeplanterLauf) {
    if (!confirm(`Lauf von ${zeitText(lauf.gestartetAm)} löschen?`)) return;
    await tue(() => api.loescheGeplantenLauf(lauf.aufgabeId));
    ladeLaeufe();
  }

  const laeuftNoch = g.letzterLauf?.stand === "laeuft" || g.letzterLauf?.stand === "wartet";

  return (
    <section className="geplant-mitte">
      <button className="knopf-klein geplant-zurueck" onClick={zurueck}>
        <Zeichen name="pfeilLinks" groesse={12} /> Alle geplanten Aufgaben
      </button>
      <div className="server-kopf">
        <h2>{g.name}</h2>
        <div className="knopfreihe">
          <button
            className="knopf haupt"
            disabled={beschaeftigt || laeuftNoch}
            title={laeuftNoch ? "Der letzte Lauf arbeitet noch oder wartet auf dich" : "Jetzt einen Lauf starten – auch wenn die Aufgabe pausiert ist"}
            onClick={() => void tue(() => api.fuehreGeplanteAus(g.id))}
          >
            <Zeichen name="start" groesse={12} /> Jetzt ausführen
          </button>
          <button className="knopf" onClick={bearbeiten} disabled={beschaeftigt}>
            Bearbeiten
          </button>
          <button className="knopf" onClick={() => void tue(() => api.setzeGeplanteAktiv(g.id, !g.aktiv))} disabled={beschaeftigt}>
            {g.aktiv ? "Pausieren" : "Aktivieren"}
          </button>
          <button className="knopf" onClick={() => void loesche()} disabled={beschaeftigt}>
            Löschen
          </button>
        </div>
      </div>
      {fehler && <div className="fehlerleiste">{fehler}</div>}
      {g.hinweis && <div className="warnleiste-klein">{g.hinweis}</div>}

      <dl className="geplant-angaben">
        <dt>Zeitplan</dt>
        <dd>
          {zeitplanText(g.zeitplan)}
          {!g.aktiv && <span className="status-marke">pausiert</span>}
        </dd>
        <dt>Nächster Lauf</dt>
        <dd>{g.naechsteAusfuehrung ? zeitText(g.naechsteAusfuehrung) : "–"}</dd>
        <dt>Agent</dt>
        <dd>
          {agentName} · {modellName}
        </dd>
        {g.gesperrteTools.length > 0 && (
          <>
            <dt>Gesperrte Tools</dt>
            <dd title="Diese Tools bekommt der Agent in den Läufen dieser Aufgabe nicht">{g.gesperrteTools.map(toolName).join(", ")}</dd>
          </>
        )}
        {g.projektId && (
          <>
            <dt>Projekt</dt>
            <dd>
              {projekt ? (
                <button className="karten-chat" onClick={() => zeigeProjekt(projekt.id)}>
                  {projekt.name}
                </button>
              ) : (
                "gibt es nicht mehr – Läufe arbeiten ohne Projekt"
              )}
            </dd>
          </>
        )}
        {g.letzterLauf && (
          <>
            <dt>Letzter Lauf</dt>
            <dd>
              {zeitText(g.letzterLauf.gestartetAm)} <span className={`lauf-status ${standKlasse[g.letzterLauf.stand]}`}>{standText[g.letzterLauf.stand]}</span>
            </dd>
          </>
        )}
      </dl>

      <details className="geplant-prompt">
        <summary>Prompt</summary>
        <div className="antwort">
          <Markdown text={g.prompt} />
        </div>
      </details>

      <h3>Läufe {g.anzahlLaeufe > 0 && <span className="leise-text">({g.anzahlLaeufe})</span>}</h3>
      {laeufe.length === 0 && <p className="leer">Noch keine Läufe. „Jetzt ausführen“ startet einen sofort.</p>}
      {laeufe.map((lauf) => (
        <LaufKarte
          key={lauf.aufgabeId}
          lauf={lauf}
          neu={neuBeimAnsehen.has(lauf.aufgabeId)}
          oeffnen={() => oeffne(lauf.aufgabeId)}
          loeschen={() => void loescheLauf(lauf)}
          zumPostfach={zeigePostfach}
        />
      ))}
      {laeufe.length === anzahl && g.anzahlLaeufe > anzahl && (
        <button className="knopf" onClick={() => setAnzahl(anzahl + schritt)}>
          Ältere zeigen ({g.anzahlLaeufe - anzahl})
        </button>
      )}
    </section>
  );
}
