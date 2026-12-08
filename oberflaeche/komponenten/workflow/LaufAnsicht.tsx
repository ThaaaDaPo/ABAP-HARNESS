// Lauf-Ansicht: was ein Lauf getan hat und gerade tut. Oben Status, Dauer, Verbrauch und das Ergebnis;
// darunter der Workflow (Stand beim Start) mit dem Status je Baustein und der Ablauf-Baum (V-36): unter
// jedem Baustein seine Elemente bzw. die Aufträge des Orchestrators, darunter die Tool-Aufrufe jedes
// Agenten – live, mit offenen Freigaben zum direkten Entscheiden und Abbrechen je Zeile (V-37).
import { ReactFlowProvider } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { laufNummern, type AblaufKnoten } from "../../../gemeinsam/ablauf.ts";
import type { BuilderUmgebung, ErgebnisAbschnitt, LaufMitSchritten } from "../../../gemeinsam/workflow/typen.ts";
import * as api from "../../api.ts";
import { useGebuendelt } from "../../live/useGebuendelt.ts";
import { useUebersicht } from "../../live/useUebersicht.ts";
import { creditText } from "../../verbrauch-text.ts";
import { AblaufBaum } from "../ablauf/AblaufBaum.tsx";
import { PostfachKarte } from "../PostfachKarte.tsx";
import { ErgebnisAnzeige } from "./ErgebnisAnzeige.tsx";
import { statusAusSchritten } from "./laufStatus.ts";
import { Leinwand } from "./leinwand/Leinwand.tsx";
import { SchrittDetails, type Handle } from "./SchrittDetails.tsx";
import { alsAnzeige, ausloeserText, dauerText, laufStatusText } from "./texte.ts";

interface Eigenschaften {
  nr: number;
  umgebung: BuilderUmgebung;
  zurueck: () => void;
  zeigeChat: (aufgabeId: string) => void;
  zeigeLauf: (nr: number) => void;
}

export function LaufAnsicht({ nr, umgebung, zurueck, zeigeChat, zeigeLauf }: Eigenschaften) {
  const [daten, setDaten] = useState<LaufMitSchritten | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState<number | null>(null);
  const [auswahl, setAuswahl] = useState<string | null>(null);
  /** null: Laufendes offen, Erledigtes zu; true/false: alles auf bzw. zu */
  const [aufgeklappt, setAufgeklappt] = useState<boolean | undefined>(undefined);

  const lade = useCallback(() => {
    api.holeLauf(nr).then(setDaten).catch((e) => setFehler(e.message));
  }, [nr]);
  const ladeGebuendelt = useGebuendelt(lade);
  useEffect(lade, [lade]);
  useUebersicht("workflows", ladeGebuendelt);
  useUebersicht("postfach", ladeGebuendelt);
  // Jeder Tool-Aufruf, jede Nachricht eines Agenten in diesem Lauf oder seinen Unter-Läufen
  const nummern = useMemo(() => laufNummern(daten?.ablauf ?? [], new Set([nr])), [daten, nr]);
  useUebersicht("ablauf", (ereignis) => {
    if (!ereignis || (ereignis.bereich === "ablauf" && ereignis.lauf !== undefined && nummern.has(ereignis.lauf))) ladeGebuendelt();
  });
  // Laufzeit läuft sichtbar mit
  const [, setTakt] = useState(0);
  useEffect(() => {
    const uhr = setInterval(() => setTakt((t) => t + 1), 1000);
    return () => clearInterval(uhr);
  }, []);

  const status = useMemo(() => (daten ? statusAusSchritten(daten.schritte) : undefined), [daten]);

  const handle: Handle = async (aktion, eintragNr = null) => {
    setBeschaeftigt(eintragNr ?? -1);
    setFehler(null);
    try {
      await aktion();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(null);
      lade();
    }
  };

  if (!daten) return <div className="detail">{fehler ? <div className="fehlerleiste">{fehler}</div> : <p className="leer">Lädt …</p>}</div>;
  const { lauf, schritte, postfach, definition } = daten;
  const aktiv = lauf.status === "laeuft" || lauf.status === "wartet";
  const fortsetzbar = (lauf.status === "unterbrochen" || lauf.status === "fehlgeschlagen") && definition !== null;
  // Fehlgeschlagene Elemente eines Stapels lassen sich neu ausführen, wenn der Lauf fertig ist
  const fehlgeschlageneElemente = schritte.filter((s) => s.typ === "element" && (s.status === "fehler" || s.status === "abgebrochen")).length;
  const wiederholbar = fehlgeschlageneElemente > 0 && (lauf.status === "erfolgreich" || lauf.status === "fehlgeschlagen") && definition !== null;
  const credits = lauf.verbrauch.nanoAiu / 1e9;
  const offene = postfach.filter((e) => e.status === "offen" || e.status === "fehlgeschlagen");
  const baum = auswahl ? daten.ablauf.filter((k) => k.id === `s:${auswahl}`) : daten.ablauf;
  // Offene Einträge stehen bei ihrem Agenten; was dort keinen Platz findet, steht über dem Baum
  const imBaum = new Set<string>();
  const sammle = (liste: AblaufKnoten[]) => liste.forEach((k) => k.art !== "unterlauf" && (k.aufgabeId && imBaum.add(k.aufgabeId), sammle(k.kinder)));
  sammle(daten.ablauf);
  const ohnePlatz = offene.filter((e) => !imBaum.has(e.aufgabeId));
  const zusatz = (knoten: AblaufKnoten): ReactNode => {
    const schritt = knoten.schluessel ? schritte.find((s) => s.schluessel === knoten.schluessel) : undefined;
    if (!schritt) return null;
    const meine = offene.filter((e) => knoten.aufgabeId !== undefined && e.aufgabeId === knoten.aufgabeId);
    return <SchrittDetails schritt={schritt} offene={meine} beschaeftigt={beschaeftigt} handle={handle} />;
  };
  const ergebnis = Array.isArray(lauf.ergebnis) && definition ? (lauf.ergebnis as ErgebnisAbschnitt[]) : null;

  return (
    <div className="detail lauf-ansicht">
      <button className="karten-chat" onClick={zurueck}>
        ← zurück
      </button>
      <div className="server-kopf">
        <h2>
          {lauf.workflowName} · Lauf #{lauf.nr}
        </h2>
        <div className="knopfreihe">
          {aktiv && (
            <button className="knopf" disabled={beschaeftigt !== null} onClick={() => confirm("Lauf abbrechen?") && handle(() => api.brecheLaufAb(nr))}>
              Abbrechen
            </button>
          )}
          {fortsetzbar && (
            <>
              <button
                className="knopf"
                disabled={beschaeftigt !== null}
                title="Den Lauf endgültig beenden; offene Freigaben werden verworfen"
                onClick={() => confirm("Lauf endgültig beenden? Offene Freigaben werden verworfen.") && handle(() => api.brecheLaufAb(nr))}
              >
                Beenden
              </button>
              <button className="knopf haupt" disabled={beschaeftigt !== null} title="Fertiges wird nicht wiederholt; Unterbrochenes macht in seiner Sitzung weiter" onClick={() => void handle(() => api.setzeLaufFort(nr))}>
                {lauf.status === "fehlgeschlagen" ? "Erneut versuchen" : "Fortsetzen"}
              </button>
            </>
          )}
          {wiederholbar && (
            <button
              className="knopf"
              disabled={beschaeftigt !== null}
              title="Nur die fehlgeschlagenen Elemente laufen neu (in neuen Sitzungen); fertige bleiben. Danach laufen alle Bausteine dahinter neu."
              onClick={() =>
                confirm(`${fehlgeschlageneElemente} fehlgeschlagene(s) Element(e) neu ausführen? Die Bausteine dahinter laufen danach ebenfalls neu.`) &&
                handle(() => api.wiederholeFehlgeschlagene(nr))
              }
            >
              Fehlgeschlagene wiederholen ({fehlgeschlageneElemente})
            </button>
          )}
        </div>
      </div>
      <div className="lauf-kennzahlen">
        <span className={`lauf-status ${lauf.status}`}>{laufStatusText[lauf.status]}</span>
        {lauf.probelauf && (
          <span className="lauf-status probelauf" title="Jedes verändernde Tool braucht in diesem Lauf deine Freigabe">
            Probelauf
          </span>
        )}
        <span>Start: {ausloeserText(lauf.ausloeser)}</span>
        <span>{new Date(lauf.gestartetAm).toLocaleString("de-DE")}</span>
        <span>Dauer {dauerText(lauf.gestartetAm, lauf.beendetAm)}</span>
        <span title="Verbrauch aller Agenten und Orchestratoren dieses Laufs">
          {creditText(lauf.verbrauch)} von {lauf.creditLimit} ({Math.round((credits / lauf.creditLimit) * 100)} %)
        </span>
        {lauf.chatAufgabeId && (
          <button className="karten-chat" onClick={() => zeigeChat(lauf.chatAufgabeId!)}>
            aus dem Chat gestartet
          </button>
        )}
        {lauf.elternLauf && (
          <button className="karten-chat" onClick={() => zeigeLauf(lauf.elternLauf!)}>
            gestartet aus Lauf #{lauf.elternLauf}
          </button>
        )}
      </div>
      {lauf.aktuellerSchritt && <p className="hinweis">Gerade: {lauf.aktuellerSchritt}</p>}
      {fehler && <div className="fehlerleiste">{fehler}</div>}
      {lauf.fehler && <div className={lauf.status === "unterbrochen" || lauf.status === "abgebrochen" ? "abbruch-hinweis" : "fehlerleiste"}>{lauf.fehler}</div>}
      {offene.length > 0 && (
        <div className="warnleiste-klein">
          {offene.length} Freigabe(n) oder Rückfrage(n) {lauf.status === "unterbrochen" ? "bleiben bestehen – nach dem Fortsetzen entscheidest du sie unten" : "warten auf dich – unten beim Agenten"}.
        </div>
      )}
      {!definition && <div className="warnleiste-klein">Lauf aus einer früheren Version des Workflow-Systems – nur zum Nachlesen.</div>}
      {ergebnis && lauf.status === "erfolgreich" && (
        <div className="lauf-ergebnis">
          <ErgebnisAnzeige laufNr={lauf.nr} abschnitte={ergebnis} />
        </div>
      )}
      {!ergebnis && lauf.ergebnis !== null && lauf.ergebnis !== undefined && (
        <div className="lauf-ergebnis">
          <pre>{alsAnzeige(lauf.ergebnis)}</pre>
        </div>
      )}
      {Object.keys(lauf.eingaben).length > 0 && (
        <details>
          <summary className="hinweis">Eingaben</summary>
          <pre>{alsAnzeige(lauf.eingaben)}</pre>
        </details>
      )}

      {definition && (
        <div className="lauf-graph">
          <ReactFlowProvider>
            <Leinwand definition={definition} umgebung={umgebung} befunde={[]} status={status} auswahl={auswahl} waehle={setAuswahl} />
          </ReactFlowProvider>
        </div>
      )}

      <div className="lauf-schritte">
        <div className="zeile-klein">
          <strong>{auswahl ? `Ablauf von „${definition?.knoten.find((k) => k.id === auswahl)?.name ?? auswahl}“` : "Ablauf"}</strong>
          {auswahl && (
            <button className="knopf-klein" onClick={() => setAuswahl(null)}>
              alle zeigen
            </button>
          )}
          <button className="knopf-klein" onClick={() => setAufgeklappt(aufgeklappt === true ? false : true)}>
            {aufgeklappt === true ? "alles zuklappen" : "alles aufklappen"}
          </button>
        </div>
        {ohnePlatz.map((eintrag) => (
          <PostfachKarte
            key={eintrag.nr}
            eintrag={eintrag}
            beschaeftigt={beschaeftigt === eintrag.nr}
            aktionen={{
              freigeben: () => handle(() => api.freigeben(eintrag.nr), eintrag.nr),
              verwerfen: () => handle(() => api.verwerfen(eintrag.nr), eintrag.nr),
              zurKenntnis: () => handle(() => api.zurKenntnis(eintrag.nr), eintrag.nr),
              antworten: (text) => handle(() => api.antworten(eintrag.nr, text), eintrag.nr),
            }}
          />
        ))}
        {baum.length === 0 && <p className="leer">{auswahl ? "Dieser Baustein lief (noch) nicht." : "Noch keine Schritte."}</p>}
        <AblaufBaum key={String(aufgeklappt)} knoten={baum} aufgeklappt={aufgeklappt} zusatz={zusatz} zeigeLauf={zeigeLauf} geaendert={lade} />
      </div>
    </div>
  );
}
