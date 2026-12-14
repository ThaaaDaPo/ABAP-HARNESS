// Freigabe im Chat, kompakt (E-157): eine Zeile mit Tool und worum es geht, rechts Ablehnen und Erlauben.
// Was der Agent senden will, steht aufgeklappt darunter – standardmäßig verborgen. Nach der Entscheidung
// verschwindet die Karte; im Prozess steht dann aufklappbar, was gesendet wurde und was zurückkam.
// Ablehnen hält nichts an: Der Agent macht ohne diesen Schritt weiter (E-158). Ein Änderungswunsch geht über
// „Ändern“ oder das normale Eingabefeld.
import { useMemo, useState } from "react";
import { stelleDar } from "../../../gemeinsam/argumente-darstellung.ts";
import type { PostfachEintrag } from "../../../gemeinsam/typen.ts";
import { ArgumenteAnzeige, ergebnisLesbar } from "../ArgumenteAnzeige.tsx";
import type { PostfachAktionen } from "../PostfachKarte.tsx";
import { Zeichen } from "../Zeichen.tsx";

interface Eigenschaften {
  eintrag: PostfachEintrag;
  aktionen: PostfachAktionen;
  beschaeftigt: boolean;
  /** Der wirkliche Tool-Aufruf nach der Freigabe – bei einem Fehler steht er in den Details */
  ausfuehrung?: { erfolgreich: boolean; ergebnis: string };
}

export function FreigabeKarte({ eintrag, aktionen, beschaeftigt, ausfuehrung }: Eigenschaften) {
  const [offen, setOffen] = useState(false);
  const [aendern, setAendern] = useState(false);
  const [wunsch, setWunsch] = useState("");
  const { kurzfassung } = useMemo(() => stelleDar(eintrag.argumente), [eintrag.argumente]);
  const fehlgeschlagen = eintrag.status === "fehlgeschlagen";
  const fehler = fehlgeschlagen ? (eintrag.ergebnis ?? ausfuehrung?.ergebnis ?? null) : null;

  function schicke() {
    if (!wunsch.trim()) return;
    aktionen.antworten(wunsch.trim());
    setWunsch("");
    setAendern(false);
  }

  return (
    <article className={`freigabe${fehlgeschlagen ? " fehlgeschlagen" : ""}`}>
      <div className="freigabe-zeile">
        <button className="freigabe-kopf" onClick={() => setOffen(!offen)} aria-expanded={offen} title={offen ? "Details zuklappen" : "Was gesendet wird"}>
          <Zeichen name={fehlgeschlagen ? "warnung" : "schild"} groesse={15} />
          <span className="freigabe-name code">{`${eintrag.server}-${eintrag.tool}`}</span>
          {kurzfassung && <span className="freigabe-kurz">{kurzfassung}</span>}
          <span className={`aufklapper${offen ? " offen" : ""}`}><Zeichen name="pfeil" groesse={12} /></span>
        </button>
        <span className="freigabe-knoepfe">
          <button className="knopf klein leise" onClick={() => setAendern(!aendern)} disabled={beschaeftigt} title="Änderungswunsch an den Agenten">
            Ändern
          </button>
          <button className="knopf klein" onClick={aktionen.verwerfen} disabled={beschaeftigt} title="Nicht ausführen – der Agent macht ohne diesen Schritt weiter">
            Ablehnen
          </button>
          <button className="knopf klein haupt" onClick={aktionen.freigeben} disabled={beschaeftigt}>
            {beschaeftigt ? "…" : fehlgeschlagen ? "Erneut" : "Erlauben"}
          </button>
        </span>
      </div>

      {aendern && (
        <input
          className="freigabe-wunsch"
          autoFocus
          value={wunsch}
          onChange={(e) => setWunsch(e.target.value)}
          onKeyDown={(taste) => {
            if (taste.key === "Enter") {
              taste.preventDefault();
              schicke();
            }
            if (taste.key === "Escape") setAendern(false);
          }}
          placeholder="Was soll der Agent ändern?"
          disabled={beschaeftigt}
        />
      )}

      {(offen || fehler) && (
        <div className="freigabe-details">
          {offen && (
            <>
              <div className="details-titel">Gesendet</div>
              <ArgumenteAnzeige argumente={eintrag.argumente} ohneKurzfassung />
            </>
          )}
          {fehler && (
            <>
              <div className="details-titel">Fehler</div>
              <pre className="fehler-text">{ergebnisLesbar(fehler)}</pre>
            </>
          )}
        </div>
      )}
    </article>
  );
}
