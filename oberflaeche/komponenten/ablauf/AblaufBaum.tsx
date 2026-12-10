// Der Ablauf-Baum (V-36): wer in einem Workflow-Lauf bzw. bei den Aufträgen eines Orchestrators was
// getan hat und gerade tut. Jede Zeile ist ein Baustein, ein Element, ein Auftrag oder ein Workflow,
// den ein Agent gestartet hat; darunter stehen die Tool-Aufrufe als Marken (anklickbar für Argumente
// und Ergebnis), Rückfragen und was der Agent geschrieben hat – in der Reihenfolge, in der es geschah.
//
// Laufendes, Wartendes und Fehlgeschlagenes ist aufgeklappt, Erledigtes zugeklappt. Was läuft, lässt
// sich an seiner Zeile abbrechen (V-37). Dieselbe Komponente zeigen Lauf-Ansicht und Chat.
import { useEffect, useState, type ReactNode } from "react";
import { irgendwoAktiv, istAktiv, type AblaufKnoten } from "../../../gemeinsam/ablauf.ts";
import * as api from "../../api.ts";
import { KiVerlauf } from "../KiVerlauf.tsx";
import { dauerText } from "../workflow/texte.ts";
import { abbruchFrage, creditsText, statusText, typText, zusammenfassung } from "./texte.ts";
import { ToolReihe } from "./ToolReihe.tsx";

interface Gemeinsam {
  /** Zusätzliches unter einer Zeile (Lauf-Ansicht: offene Freigaben, Eingabe, Ergebnis) */
  zusatz?: (knoten: AblaufKnoten) => ReactNode;
  zeigeLauf?: (nr: number) => void;
  /** Auftrag im Chat: den beauftragten Agenten als Unter-Chat öffnen */
  zeigeChat?: (aufgabeId: string) => void;
  /** true/false: alles auf- bzw. zugeklappt; sonst Laufendes offen, Erledigtes zu */
  aufgeklappt?: boolean;
  brecheAb: (knoten: AblaufKnoten) => void;
  beschaeftigt: string | null;
}

interface Eigenschaften extends Omit<Gemeinsam, "brecheAb" | "beschaeftigt"> {
  knoten: AblaufKnoten[];
  /** Nach einem Abbruch: neu laden */
  geaendert?: () => void;
}

export function AblaufBaum({ knoten, geaendert, ...rest }: Eigenschaften) {
  const [beschaeftigt, setBeschaeftigt] = useState<string | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  // Laufzeiten zählen sichtbar mit, solange etwas läuft
  const aktiv = irgendwoAktiv(knoten);
  const [, setTakt] = useState(0);
  useEffect(() => {
    if (!aktiv) return;
    const uhr = setInterval(() => setTakt((t) => t + 1), 1000);
    return () => clearInterval(uhr);
  }, [aktiv]);

  const brecheAb = async (k: AblaufKnoten) => {
    if (!k.abbrechen || !confirm(abbruchFrage(k))) return;
    setBeschaeftigt(k.id);
    setFehler(null);
    try {
      await api.brecheAblaufAb(k.abbrechen);
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(null);
      geaendert?.();
    }
  };

  return (
    <div className="ablauf-baum">
      {fehler && <div className="fehlerleiste">{fehler}</div>}
      <Kinder liste={knoten} {...rest} brecheAb={brecheAb} beschaeftigt={beschaeftigt} />
    </div>
  );
}

/** Aufeinanderfolgende Tool-Aufrufe stehen als eine Reihe kleiner Marken da */
function gruppiere(liste: AblaufKnoten[]): (AblaufKnoten | AblaufKnoten[])[] {
  const gruppen: (AblaufKnoten | AblaufKnoten[])[] = [];
  for (const k of liste) {
    const letzte = gruppen.at(-1);
    if (k.art === "tool" && Array.isArray(letzte)) letzte.push(k);
    else gruppen.push(k.art === "tool" ? [k] : k);
  }
  return gruppen;
}

function Kinder({ liste, ...rest }: Gemeinsam & { liste: AblaufKnoten[] }) {
  return (
    <>
      {gruppiere(liste).map((g) => {
        if (Array.isArray(g)) return <ToolReihe key={g[0].id} tools={g} />;
        if (g.art === "nachricht") return <Nachricht key={g.id} knoten={g} />;
        if (g.art === "rueckfrage") return <Rueckfrage key={g.id} knoten={g} />;
        return <Zeile key={g.id} knoten={g} {...rest} />;
      })}
    </>
  );
}

function Zeile({ knoten, ...rest }: Gemeinsam & { knoten: AblaufKnoten }) {
  const { zusatz, zeigeLauf, zeigeChat, aufgeklappt, brecheAb, beschaeftigt } = rest;
  const [offen, setOffen] = useState<boolean | null>(null);
  const [verlaufOffen, setVerlaufOffen] = useState(false);
  const { kinder, status } = knoten;
  const standard = aufgeklappt ?? (knoten.art === "baustein" || istAktiv(status) || status === "fehler");
  const istOffen = offen ?? standard;
  // Unter einem Unter-Lauf gehört der Zusatz (Protokoll, Freigaben) zu dessen eigener Lauf-Ansicht
  const weiter = knoten.art === "unterlauf" ? { ...rest, zusatz: undefined } : rest;

  return (
    <div className={`ablauf-knoten art-${knoten.art} ${status}`}>
      <div className="ablauf-kopf">
        {kinder.length > 0 ? (
          <button className="ablauf-pfeil" onClick={() => setOffen(!istOffen)} title={istOffen ? "zuklappen" : "aufklappen"}>
            {istOffen ? "▾" : "▸"}
          </button>
        ) : (
          <span className="ablauf-pfeil" />
        )}
        <span className={`ablauf-punkt ${status}`} title={statusText[status]} />
        {knoten.typ && typText[knoten.typ] && <span className="schritt-art">{typText[knoten.typ]}</span>}
        {knoten.art === "unterlauf" && <span className="schritt-art">Workflow</span>}
        <strong className="ablauf-titel">{knoten.titel}</strong>
        {knoten.agent && knoten.art !== "auftrag" && <span className="ablauf-agent">{knoten.agent}</span>}
        <span className={`ablauf-zustand ${status}`}>{statusText[status]}</span>
        {knoten.gestartetAm && status !== "offen" && <span className="hinweis">{dauerText(knoten.gestartetAm, knoten.beendetAm ?? null)}</span>}
        {knoten.credits !== undefined && knoten.credits > 0 && <span className="hinweis">{creditsText(knoten.credits)}</span>}
        <span className="ablauf-knoepfe">
          {knoten.aufgabeId && knoten.art !== "unterlauf" && (
            <button className="knopf-klein" onClick={() => setVerlaufOffen(!verlaufOffen)}>
              {verlaufOffen ? "Verlauf zu" : "Verlauf"}
            </button>
          )}
          {knoten.art === "auftrag" && knoten.aufgabeId && zeigeChat && (
            <button className="knopf-klein" onClick={() => zeigeChat(knoten.aufgabeId!)} title="Den beauftragten Agenten als Unter-Chat öffnen">
              Chat
            </button>
          )}
          {knoten.laufNr !== undefined && zeigeLauf && (
            <button className="knopf-klein" onClick={() => zeigeLauf(knoten.laufNr!)}>
              öffnen
            </button>
          )}
          {knoten.abbrechen && (
            <button className="ablauf-stopp" disabled={beschaeftigt !== null} onClick={() => brecheAb(knoten)} title={abbruchFrage(knoten)}>
              ⏹ {knoten.art === "baustein" ? "Anhalten" : "Abbrechen"}
            </button>
          )}
        </span>
      </div>
      {knoten.text && <div className={`ablauf-text art-${knoten.art}`}>{knoten.text}</div>}
      {knoten.meldung && <div className={status === "fehler" ? "fehler-text" : "hinweis"}>{knoten.meldung}</div>}
      {zusatz?.(knoten)}
      {verlaufOffen && knoten.aufgabeId && <KiVerlauf aufgabeId={knoten.aufgabeId} />}
      {kinder.length > 0 &&
        (istOffen ? (
          <div className="ablauf-kinder">
            <Kinder liste={kinder} {...weiter} />
          </div>
        ) : (
          <button className="ablauf-zusammenfassung" onClick={() => setOffen(true)}>
            {zusammenfassung(kinder)}
          </button>
        ))}
      {knoten.ergebnis && (
        <details className="ablauf-ergebnis">
          <summary className="hinweis">Ergebnis</summary>
          <pre>{knoten.ergebnis}</pre>
        </details>
      )}
    </div>
  );
}

/** Was der Agent geschrieben hat – gekürzt auf wenige Zeilen, ein Klick zeigt alles */
function Nachricht({ knoten }: { knoten: AblaufKnoten }) {
  const [ganz, setGanz] = useState(false);
  return (
    <div className={`ablauf-nachricht ${knoten.status}${ganz ? " ganz" : ""}`} onClick={() => setGanz(!ganz)} title={ganz ? "kürzen" : "ganz zeigen"}>
      {knoten.text}
    </div>
  );
}

function Rueckfrage({ knoten }: { knoten: AblaufKnoten }) {
  return (
    <div className={`ablauf-rueckfrage ${knoten.status}`}>
      <strong>Rückfrage:</strong> {knoten.text}
      {knoten.ergebnis && <div className="hinweis">Antwort: {knoten.ergebnis}</div>}
      {knoten.status === "wartet" && <div className="hinweis">Wartet auf deine Antwort.</div>}
    </div>
  );
}
