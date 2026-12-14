// Eine geplante Aufgabe: Kopf mit Zurück, „Ausführen“, Bearbeiten und „⋯“ (Pausieren, Löschen), darunter eine
// leise Zeile mit Zeitplan, nächstem Lauf, Agent, Projekt und gesperrten Tools, der Prompt als Zitat und alle Läufe,
// neueste oben. Was hier angezeigt wird, gilt als gesehen: Beendete Läufe verlieren ihren „neu“-Vermerk in der
// Liste. Auf dieser Seite bleiben sie markiert, bis du sie verlässt.
import { useCallback, useEffect, useState } from "react";
import type { GeplanteAufgabe, GeplanterLauf } from "../../../gemeinsam/geplant.ts";
import type { Projekt } from "../../../gemeinsam/projekt.ts";
import * as api from "../../api.ts";
import { useGebuendelt } from "../../live/useGebuendelt.ts";
import { useUebersicht } from "../../live/useUebersicht.ts";
import { MehrMenue } from "../MehrMenue.tsx";
import { Zeichen } from "../Zeichen.tsx";
import { LaufKarte } from "./LaufKarte.tsx";
import { toolName, zeitplanText, zeitText } from "./texte.ts";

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
  zeigeProjekt: (id: string) => void;
}

export function AufgabeUebersicht({ aufgabe: g, agentName, modellName, projekt, zurueck, bearbeiten, geaendert, geloescht, oeffne, zeigeProjekt }: Eigenschaften) {
  const [laeufe, setLaeufe] = useState<GeplanterLauf[]>([]);
  const [anzahl, setAnzahl] = useState(schritt);
  const [fehler, setFehler] = useState<string | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [promptGanz, setPromptGanz] = useState(false);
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
      <header className="geplant-kopf">
        <button className="knopf-symbol gross" onClick={zurueck} title="Alle geplanten Aufgaben" aria-label="Zurück">
          <Zeichen name="pfeilLinks" groesse={16} />
        </button>
        <h2>{g.name}</h2>
        {!g.aktiv && (
          <span className="marke" title="Startet nicht nach Zeitplan – „Ausführen“ geht trotzdem">
            pausiert
          </span>
        )}
        <button
          className="knopf klein haupt"
          disabled={beschaeftigt || laeuftNoch}
          title={laeuftNoch ? "Der letzte Lauf arbeitet noch oder wartet auf dich" : "Jetzt einen Lauf starten"}
          onClick={() => void tue(() => api.fuehreGeplanteAus(g.id))}
        >
          <Zeichen name="start" groesse={11} /> Ausführen
        </button>
        <button className="knopf-symbol gross" onClick={bearbeiten} disabled={beschaeftigt} title="Bearbeiten">
          <Zeichen name="stift" groesse={15} />
        </button>
        <MehrMenue
          eintraege={[
            g.aktiv
              ? { titel: "Pausieren", zeichen: "pause", aktion: () => void tue(() => api.setzeGeplanteAktiv(g.id, false)), deaktiviert: beschaeftigt }
              : { titel: "Fortsetzen", zeichen: "start", aktion: () => void tue(() => api.setzeGeplanteAktiv(g.id, true)), deaktiviert: beschaeftigt },
            { titel: "Löschen", zeichen: "papierkorb", aktion: () => void loesche(), gefaehrlich: true, deaktiviert: beschaeftigt },
          ]}
        />
      </header>
      {fehler && <div className="fehlerleiste">{fehler}</div>}
      {g.hinweis && <div className="warnleiste-klein">{g.hinweis}</div>}

      <div className="geplant-meta">
        <span title="Zeitplan">
          <Zeichen name="uhr" groesse={13} />
          {zeitplanText(g.zeitplan)}
        </span>
        {g.aktiv && g.naechsteAusfuehrung && <span title="Nächster Lauf">als Nächstes {zeitText(g.naechsteAusfuehrung)}</span>}
        <span title="Agent · Modell">
          <Zeichen name="agent" groesse={13} />
          {agentName} · {modellName}
        </span>
        {g.projektId &&
          (projekt ? (
            <button className="geplant-meta-link" onClick={() => zeigeProjekt(projekt.id)} title="Projekt öffnen">
              <Zeichen name="ordner" groesse={13} />
              {projekt.name}
            </button>
          ) : (
            <span className="geplant-meta-fehlt" title="Das Projekt gibt es nicht mehr – Läufe arbeiten ohne Projekt">
              <Zeichen name="ordner" groesse={13} />
              Projekt fehlt
            </span>
          ))}
        {g.gesperrteTools.length > 0 && (
          <span title={`Bekommt der Agent in den Läufen nicht: ${g.gesperrteTools.map(toolName).join(", ")}`}>
            <Zeichen name="schild" groesse={13} />
            {g.gesperrteTools.length} {g.gesperrteTools.length === 1 ? "Tool" : "Tools"} gesperrt
          </span>
        )}
      </div>

      <p
        className={promptGanz ? "geplant-prompt ganz" : "geplant-prompt"}
        onClick={() => setPromptGanz(!promptGanz)}
        title={promptGanz ? "Prompt" : "Prompt – klicken für den ganzen Text"}
      >
        {g.prompt}
      </p>

      <div className="geplant-abschnitt">
        Läufe {g.anzahlLaeufe > 0 && <span className="pf-leise">{g.anzahlLaeufe}</span>}
      </div>
      {laeufe.length === 0 && <p className="leise-text">Noch keine Läufe.</p>}
      <div className="pf-liste">
        {laeufe.map((lauf, i) => (
          <LaufKarte
            key={lauf.aufgabeId}
            lauf={lauf}
            neu={neuBeimAnsehen.has(lauf.aufgabeId)}
            anfangsOffen={i === 0}
            oeffnen={() => oeffne(lauf.aufgabeId)}
            loeschen={() => void loescheLauf(lauf)}
          />
        ))}
      </div>
      {laeufe.length === anzahl && g.anzahlLaeufe > anzahl && (
        <button className="knopf klein leise geplant-aeltere" onClick={() => setAnzahl(anzahl + schritt)}>
          Ältere zeigen ({g.anzahlLaeufe - anzahl})
        </button>
      )}
    </section>
  );
}
