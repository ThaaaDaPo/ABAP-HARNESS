// Ein Eintrag im Postfach: Freigabe, Rückfrage oder Meldung. Kopf: was passiert (Tool und Kurzfassung bzw.
// die Frage), darunter woher (geplante Aufgabe/Workflow) und welcher Agent. Aufgeklappt: warum (Anlass),
// die Argumente, Ergebnis, Antwort, Kontext und die Aktionen. Offene Freigaben und Rückfragen sind aufgeklappt;
// offene Rückfragen zeigen den Fragedialog mit den Vorschlägen des Agenten zum Anklicken (wie im Chat).
// Ablehnen bricht nichts ab – der Agent macht ohne den Schritt weiter (E-158).
import { useMemo, useState } from "react";
import { stelleDar } from "../../../gemeinsam/argumente-darstellung.ts";
import type { PostfachEintrag } from "../../../gemeinsam/typen.ts";
import { ArgumenteAnzeige, ergebnisLesbar } from "../ArgumenteAnzeige.tsx";
import { FrageDialog, fragenAus } from "../chat/FrageDialog.tsx";
import { Zeichen, type ZeichenName } from "../Zeichen.tsx";
import { zeitText } from "../geplant/texte.ts";
import { Anlass, AuftragUndVorher } from "./KontextAnzeige.tsx";
import { QuelleMarke } from "./QuelleMarke.tsx";
import { frageVon, istOffen, statusText } from "./texte.ts";

export interface EintragAktionen {
  freigeben: () => void;
  verwerfen: () => void;
  zurKenntnis: () => void;
  antworten: (text: string) => void;
  /** Zum Lauf (geplante Aufgabe, Workflow) bzw. Chat */
  oeffnen: () => void;
}

interface Eigenschaften {
  eintrag: PostfachEintrag;
  aktionen: EintragAktionen;
  /** Eine Aktion für diesen Eintrag läuft gerade (Freigeben kann dauern) */
  beschaeftigt: boolean;
}

const zeichen: Record<PostfachEintrag["art"], ZeichenName> = { freigabe: "schild", rueckfrage: "frage", meldung: "info" };

export function EintragKarte({ eintrag: e, aktionen, beschaeftigt }: Eigenschaften) {
  const offen = istOffen(e);
  const [auf, setAuf] = useState(offen && e.art !== "meldung");
  const [antwortFeld, setAntwortFeld] = useState(false);
  const [text, setText] = useState("");
  const kurzfassung = useMemo(() => (e.art === "rueckfrage" ? "" : stelleDar(e.argumente).kurzfassung), [e]);
  const k = e.kontext;

  function schicke() {
    if (!text.trim()) return;
    aktionen.antworten(text.trim());
    setText("");
    setAntwortFeld(false);
  }

  // Bei offenen Freigaben und Rückfragen ist das Feld immer da, sonst auf Knopfdruck.
  // Abgeschlossene Workflow-Einträge haben keins – dort wartet niemand mehr.
  const feldImmerDa = offen && e.art !== "meldung";
  const antwortMoeglich = e.workflowLauf === null || offen;
  const ungelesen = e.art === "meldung" && offen;
  // Offene Rückfrage: Fragen und Vorschläge stehen im Dialog – aufgeklappt sagt der Kopf nur, wie viele es sind
  const dialog = offen && e.art === "rueckfrage";
  const anzahlFragen = e.art === "rueckfrage" ? fragenAus(e).length : 0;

  return (
    <article className={`pf-karte ${e.art}${offen ? " offen" : ""}${ungelesen ? " ungelesen" : ""}`}>
      <div className="pf-kopf">
        <button className="pf-aufklappen" onClick={() => setAuf(!auf)} aria-expanded={auf}>
          <span className={`pf-symbol ${e.art}`}>
            <Zeichen name={zeichen[e.art]} groesse={14} />
          </span>
          {e.art === "rueckfrage" ? (
            // Aufgeklappt bricht die Frage um und steht ganz da – ohne sie im Inhalt zu wiederholen
            <span className={`pf-titel${auf && !dialog ? " umbruch" : ""}`}>
              {dialog && auf ? (anzahlFragen > 1 ? `${anzahlFragen} Fragen` : "Rückfrage") : frageVon(e)}
            </span>
          ) : (
            <span className="pf-titel">
              <span className="pf-tool">{e.tool}</span>
              {kurzfassung && <span className="pf-kurz">{kurzfassung}</span>}
            </span>
          )}
        </button>
        {!offen && <span className={`pf-status ${e.status}`}>{statusText(e)}</span>}
        {e.status === "fehlgeschlagen" && <span className="pf-status fehlgeschlagen">fehlgeschlagen</span>}
        <span className="pf-zeit" title={new Date(e.erstelltAm).toLocaleString("de-DE")}>
          {zeitText(e.erstelltAm)}
        </span>
        {ungelesen && (
          <button className="symbol-knopf" onClick={aktionen.zurKenntnis} disabled={beschaeftigt} title="Gelesen" aria-label="Gelesen">
            <Zeichen name="haken" groesse={14} />
          </button>
        )}
      </div>

      {k && (
        <div className="pf-meta">
          <QuelleMarke quelle={k.quelle} oeffnen={aktionen.oeffnen} />
          {k.agent && (
            <span className="pf-agent">
              <Zeichen name="agent" groesse={12} />
              {k.agent}
            </span>
          )}
          {k.beauftragtVon && <span className="pf-leise">beauftragt von {k.beauftragtVon}</span>}
          <span className="pf-leise pf-nr">#{e.nr}</span>
        </div>
      )}

      {auf && (
        <div className="pf-inhalt">
          {(e.art !== "rueckfrage" || dialog) && k?.anlass && <Anlass text={k.anlass} />}

          {e.art !== "rueckfrage" && (
            <div className="pf-aufruf">
              <div className="pf-label">
                {e.server} · {e.tool}
              </div>
              <ArgumenteAnzeige argumente={e.argumente} ohneKurzfassung />
            </div>
          )}

          {dialog && (
            <FrageDialog eintrag={e} eingebettet antworten={aktionen.antworten} verwerfen={aktionen.verwerfen} beschaeftigt={beschaeftigt} />
          )}

          {e.ergebnis && (
            <div>
              <div className={`pf-label${e.status === "fehlgeschlagen" ? " fehler" : ""}`}>{e.status === "fehlgeschlagen" ? "Fehler" : "Ergebnis"}</div>
              <pre className="pf-ergebnis">{ergebnisLesbar(e.ergebnis)}</pre>
            </div>
          )}
          {e.antwort && (
            <div>
              <div className="pf-label">Deine Antwort</div>
              <p className="pf-antwort">{e.antwort}</p>
            </div>
          )}

          {k && <AuftragUndVorher kontext={k} />}

          {offen && e.art === "freigabe" && (
            <div className="pf-aktionen">
              <button className="knopf haupt" onClick={aktionen.freigeben} disabled={beschaeftigt}>
                {beschaeftigt ? "Läuft …" : e.status === "fehlgeschlagen" ? "Erneut freigeben" : "Freigeben"}
              </button>
              <button className="knopf" onClick={aktionen.verwerfen} disabled={beschaeftigt} title="Nicht ausführen – der Agent macht ohne diesen Schritt weiter">
                Ablehnen
              </button>
            </div>
          )}
          {offen && e.art === "meldung" && !antwortFeld && (
            <div className="pf-aktionen">
              <button className="knopf klein" onClick={aktionen.zurKenntnis} disabled={beschaeftigt}>
                <Zeichen name="haken" groesse={13} /> Gelesen
              </button>
              {antwortMoeglich && (
                <button className="knopf klein leise" onClick={() => setAntwortFeld(true)}>
                  Antworten
                </button>
              )}
            </div>
          )}
          {!offen && !antwortFeld && antwortMoeglich && (
            <div className="pf-aktionen">
              <button className="knopf klein leise" onClick={() => setAntwortFeld(true)}>
                Antworten
              </button>
            </div>
          )}

          {((feldImmerDa && !dialog) || antwortFeld) && (
            <div className="pf-eingabe">
              <textarea
                value={text}
                onChange={(t) => setText(t.target.value)}
                // Wie im Eingabefeld: Enter schickt ab, Umschalt+Enter macht eine neue Zeile
                onKeyDown={(taste) => {
                  if (taste.key === "Enter" && !taste.shiftKey) {
                    taste.preventDefault();
                    schicke();
                  }
                }}
                rows={1}
                placeholder={e.art === "freigabe" && offen ? "Änderung wünschen …" : "Antworten …"}
              />
              <button className="rund-knopf" onClick={schicke} disabled={!text.trim() || beschaeftigt} title="Senden" aria-label="Senden">
                <Zeichen name="senden" groesse={15} />
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
