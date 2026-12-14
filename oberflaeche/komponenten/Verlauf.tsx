// Der Verlauf eines Chats, Runde für Runde (E-107):
//   deine Nachricht
//   Prozess – eine leise Zeile mit der aktuellen Aktion bzw. einer Zusammenfassung, aufklappbar
//   was auf dich wartet – kompakte Freigabe oder der Fragedialog (E-157, E-110)
//   die Antwort des Agenten (Markdown, E-59) – das Ergebnis, deutlich vom Prozess abgesetzt
//   bereitgestellte Dateien zum Download (E-159)
//   Code-Änderungen mit Keep/Undo (E-108)
//   Fußzeile: Agent, Modell, Verbrauch, Kopieren
// Dieselbe Komponente zeigt den Verlauf eines Agenten im Workflow (KiVerlauf) – dort nur zum Lesen.
import { useEffect, useRef } from "react";
import type { AdtEntwurf, AngehaengteDatei, AufgabenStatus, BereitgestellteDatei, PostfachEintrag, VerbrauchSumme } from "../../gemeinsam/typen.ts";
import { arbeitsdateiAdresse, dateiAdresse } from "../api.ts";
import { groessenText } from "../dateien-lesen.ts";
import { verbrauchText } from "../verbrauch-text.ts";
import { AenderungsListe } from "./chat/AenderungsListe.tsx";
import { FrageDialog } from "./chat/FrageDialog.tsx";
import { FreigabeKarte } from "./chat/FreigabeKarte.tsx";
import { ProzessAnzeige, type LiveStand } from "./chat/ProzessAnzeige.tsx";
import { bildeRunden, type AnzeigeEreignis, type Runde } from "./chat/runden.ts";
import { KopierKnopf } from "./KopierKnopf.tsx";
import { Markdown } from "./Markdown.tsx";
import type { PostfachAktionen } from "./PostfachKarte.tsx";
import { Zeichen } from "./Zeichen.tsx";

/**
 * Was die App vor Davids Nachricht an den Agenten gehängt hat – aufklappbar, damit nichts verborgen bleibt.
 * `projekt`: Projektkontext, mit dem die Sitzung aufgebaut wurde (steht im Systemprompt, nicht in der Nachricht).
 */
function Mitgeschickt({ hinweis, notiz, projekt }: { hinweis: string; notiz: string; projekt?: string }) {
  const teile = [projekt && "Projektkontext (im Systemprompt)", hinweis && "Hinweis der App", notiz && "Übergabenotiz"].filter(Boolean).join(", ");
  return (
    <details className="mitgeschickt">
      <summary>
        <Zeichen name="info" groesse={12} /> Die App hat dem Agenten dazu mitgeschickt: {teile}
      </summary>
      {projekt && <pre>{projekt}</pre>}
      {hinweis && <pre>{`[Hinweis der App: ${hinweis}]`}</pre>}
      {notiz && <pre>{notiz}</pre>}
    </details>
  );
}

interface Eigenschaften {
  aufgabeId: string;
  ereignisse: AnzeigeEreignis[];
  status: AufgabenStatus;
  /** Text, den der Agent gerade schreibt (noch nicht fertig) */
  laufenderText: string;
  /** Was das Modell gerade denkt (live) */
  denkText?: string;
  /** Was der Agent laut Copilot gerade vorhat (live) */
  absicht?: string;
  /** Was die laufende Antwort bisher verbraucht hat (live) */
  laufVerbrauch?: VerbrauchSumme | null;
  /** Vorschläge und Rückfragen dieses Chats, mit aktuellem Stand */
  eintraege: PostfachEintrag[];
  aktionen: (eintrag: PostfachEintrag) => PostfachAktionen;
  /** Nummer des Eintrags, für den gerade eine Aktion läuft */
  beschaeftigt: number | null;
  /** Zur Lauf-Ansicht eines Workflows, den der Agent gestartet hat */
  zeigeLauf?: (nr: number) => void;
  /** Einen Unter-Chat (beauftragter Agent) als Chat öffnen */
  zeigeChat?: (aufgabeId: string) => void;
  /** Objekte mit ungespeicherten Änderungen (nur im Chat, nicht im Workflow-Verlauf) */
  entwuerfe?: AdtEntwurf[];
  /** Nach Keep/Undo: Entwürfe neu laden */
  aenderungenGeaendert?: () => void;
  /** Ohne Knöpfe für Änderungen (Verlauf eines Agenten im Workflow) */
  nurLesen?: boolean;
}

const laufendeStatus: AufgabenStatus[] = ["arbeitet", "wartet", "eingereiht"];

// Ältere Nachrichten können noch art "pdf" haben (vor E-103) – die erscheinen als „Datei“
const artNamen: Record<AngehaengteDatei["art"], string> = {
  text: "Text",
  dokument: "Dokument",
  tabelle: "Tabelle",
  praesentation: "Präsentation",
  bild: "Bild",
  sonstige: "Datei",
};

/** Angehängte Dateien an Davids Nachricht: Name zum Herunterladen, Art, Größe und was der Agent davon lesen kann */
function Dateien({ aufgabeId, dateien }: { aufgabeId: string; dateien: AngehaengteDatei[] }) {
  return (
    <div className="nachricht-dateien">
      {dateien.map((d) => {
        const lesbar = d.bildFuersModell ? "als Bild beim Modell" : d.zeichen !== null ? `${d.zeichen.toLocaleString("de-DE")} Zeichen Text` : "nicht lesbar";
        return (
          <a key={d.pfad} className="datei-marke" href={dateiAdresse(aufgabeId, d.pfad)} title={d.hinweis ?? `${d.pfad} im Arbeitsordner`}>
            <Zeichen name="bueroklammer" groesse={13} />
            <span>
              {d.name}
              <span className="datei-info">
                {artNamen[d.art] ?? "Datei"} · {groessenText(d.groesse)} · {lesbar}
              </span>
            </span>
          </a>
        );
      })}
    </div>
  );
}

/** Dateien, die der Agent bereitgestellt hat – ein Klick lädt sie herunter */
export function Downloads({ aufgabeId, dateien }: { aufgabeId: string; dateien: BereitgestellteDatei[] }) {
  return (
    <div className="downloads">
      {dateien.map((d) => (
        <a key={d.pfad} className="download" href={arbeitsdateiAdresse(aufgabeId, d.pfad)} title={d.beschreibung ?? d.pfad} download>
          <Zeichen name="datei" groesse={16} />
          <span className="download-text">
            <span className="download-name">{d.name}</span>
            <span className="download-info">{groessenText(d.groesse)}</span>
          </span>
          <Zeichen name="herunterladen" groesse={15} />
        </a>
      ))}
    </div>
  );
}

/** Kleine Zeile unter der Antwort: wer, womit, was es gekostet hat */
function Fusszeile({ runde, text }: { runde: Runde; text: string | null }) {
  const teile = [runde.agent, runde.modell].filter(Boolean);
  if (teile.length === 0 && !runde.verbrauch && !text) return null;
  return (
    <div className="antwort-fuss">
      {text && <KopierKnopf text={text} titel="Antwort kopieren" />}
      {teile.length > 0 && <span>{teile.join(" · ")}</span>}
      {runde.modellVomAgenten && (
        <span title="Beauftragt (z. B. vom Sprachassistenten): Der Agent arbeitet dann mit dem Modell aus seinen Einstellungen, nicht mit der Wahl des Chats.">
          Modell des Agenten
        </span>
      )}
      {runde.verbrauch && runde.verbrauch.aufrufe > 0 && <span title="Verbrauch dieser Nachricht, laut Copilot">{verbrauchText(runde.verbrauch)}</span>}
    </div>
  );
}

export function Verlauf(e: Eigenschaften) {
  const { aufgabeId, ereignisse, status, laufenderText, eintraege, aktionen, beschaeftigt } = e;
  const ende = useRef<HTMLDivElement>(null);
  const laeuft = laufendeStatus.includes(status);
  const gesperrt = laeuft;

  // Bei neuen Inhalten nach unten scrollen
  useEffect(() => {
    ende.current?.scrollIntoView({ block: "end" });
  }, [ereignisse.length, laufenderText, e.denkText]);

  const runden = bildeRunden(ereignisse, laeuft);
  // Behalten und Zurücknehmen im Verlauf: die Änderungslisten laden dann neu
  const aenderungsStand = ereignisse.filter((x) => x.art === "adt_behalten" || x.art === "adt_zurueckgenommen" || x.art === "adt_entwurf_verworfen").length;
  const offen = (nr: number) => eintraege.find((x) => x.nr === nr && (x.status === "offen" || x.status === "fehlgeschlagen"));

  if (runden.length === 0 && !laeuft) {
    if (e.nurLesen) return <div className="verlauf"><p className="leise-text">Noch nichts passiert.</p></div>;
    return (
      <div className="verlauf leer-verlauf">
        <div className="begruessung">
          <h1>Was steht an?</h1>
          <p>Schreib dem Agenten – oder sprich mit ihm über das Mikrofon unten.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="verlauf">
      <div className="verlauf-spalte">
        {runden.map((runde, i) => {
          const letzte = i === runden.length - 1;
          const imGang = letzte && laeuft;
          // Schreibt der Agent schon weiter, ist sein letzter fertiger Text nur noch Zwischentext
          const weiter = imGang && laufenderText && runde.ausgabe;
          const anzeige: Runde = weiter ? { ...runde, schritte: [...runde.schritte, { art: "zwischentext", text: runde.ausgabe! }], ausgabe: null } : runde;
          const live: LiveStand | null = imGang ? { status, denkText: e.denkText ?? "", schreibText: laufenderText, absicht: e.absicht ?? "" } : null;
          const offeneFreigaben = anzeige.schritte.flatMap((s) => (s.art === "postfach" && s.eintragsArt === "freigabe" && offen(s.nr) ? [{ schritt: s, eintrag: offen(s.nr)! }] : []));
          const offeneFragen = anzeige.schritte.flatMap((s) => (s.art === "postfach" && s.eintragsArt === "rueckfrage" && offen(s.nr) ? [offen(s.nr)!] : []));
          const ausgabe = imGang && laufenderText ? laufenderText : anzeige.ausgabe;

          return (
            <section key={runde.schluessel} className="runde">
              {runde.nutzer && (
                <div className="nachricht-nutzer">
                  <div className="nutzer-blase">
                    {runde.nutzer.quelle === "sprache" && (
                      <span className="quelle-sprache" title="Vom Sprachassistenten aus dem Gespräch übergeben">
                        <Zeichen name="mikrofon" groesse={12} /> per Sprache
                      </span>
                    )}
                    {runde.nutzer.text}
                    {runde.nutzer.dateien && runde.nutzer.dateien.length > 0 && <Dateien aufgabeId={aufgabeId} dateien={runde.nutzer.dateien} />}
                  </div>
                  {runde.mitgeschickt.map((m, j) => (
                    <Mitgeschickt key={j} hinweis={m.hinweis} notiz={m.notiz} projekt={m.projekt} />
                  ))}
                </div>
              )}

              <ProzessAnzeige runde={anzeige} live={live} eintraege={eintraege} aufgabeId={aufgabeId} chatAktiv={laeuft} zeigeLauf={e.zeigeLauf} zeigeChat={e.zeigeChat} />

              {offeneFreigaben.map(({ schritt, eintrag }) => (
                <FreigabeKarte
                  key={eintrag.nr}
                  eintrag={eintrag}
                  aktionen={aktionen(eintrag)}
                  beschaeftigt={beschaeftigt === eintrag.nr}
                  ausfuehrung={schritt.ausfuehrung?.ende}
                />
              ))}
              {offeneFragen.map((eintrag) => (
                <FrageDialog
                  key={eintrag.nr}
                  eintrag={eintrag}
                  antworten={(text) => aktionen(eintrag).antworten(text)}
                  verwerfen={() => aktionen(eintrag).verwerfen()}
                  beschaeftigt={beschaeftigt === eintrag.nr}
                />
              ))}

              {ausgabe && (
                <div className={`antwort${imGang && laufenderText ? " schreibt" : ""}`}>
                  <Markdown text={ausgabe} />
                </div>
              )}

              {runde.downloads.length > 0 && <Downloads aufgabeId={aufgabeId} dateien={runde.downloads} />}

              {runde.abschluss.map((a, j) => (
                <div key={j} className={`abschluss ${a.art}`}>
                  <Zeichen name={a.art === "fehler" ? "warnung" : "stopp"} groesse={13} />
                  {a.text}
                </div>
              ))}

              {!imGang && (runde.aenderungen.length > 0 || (letzte && (e.entwuerfe?.length ?? 0) > 0)) && (
                <AenderungsListe
                  aufgabeId={aufgabeId}
                  ids={runde.aenderungen}
                  entwuerfe={letzte ? e.entwuerfe : undefined}
                  gesperrt={gesperrt}
                  nurLesen={e.nurLesen}
                  stand={aenderungsStand}
                  geaendert={() => e.aenderungenGeaendert?.()}
                />
              )}

              {!imGang && <Fusszeile runde={runde} text={anzeige.ausgabe} />}
              {imGang && e.laufVerbrauch && e.laufVerbrauch.aufrufe > 0 && (
                <div className="antwort-fuss" title="Verbrauch dieser Antwort bisher, laut Copilot – wächst mit jedem Modellaufruf">
                  <span>bisher {verbrauchText(e.laufVerbrauch)}</span>
                </div>
              )}
            </section>
          );
        })}
        <div ref={ende} />
      </div>
    </div>
  );
}
