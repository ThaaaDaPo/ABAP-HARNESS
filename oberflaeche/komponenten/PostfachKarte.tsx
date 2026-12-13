// Ein Eintrag im Postfach: was der Agent vorschlägt, fragt oder gemeldet hat, und die passenden Aktionen.
// Unter den Knöpfen steht jeweils, was passiert – damit klar ist, wann die KI wieder ins Spiel kommt.
// Einträge aus Workflows: Es wartet nur die betroffene Aufgabe des Laufs im Aufruf (wie im Chat).
// Ablehnen bricht dort nicht ab – der Agent erfährt es und reagiert darauf.
import { useState } from "react";
import type { PostfachEintrag, PostfachStatus } from "../../gemeinsam/typen.ts";
import { ArgumenteAnzeige } from "./ArgumenteAnzeige.tsx";
import { Zeichen } from "./Zeichen.tsx";

export interface PostfachAktionen {
  freigeben: () => void;
  verwerfen: () => void;
  zurKenntnis: () => void;
  antworten: (text: string) => void;
  /** Nur auf der Postfach-Seite */
  zeigeChat?: () => void;
  /** Eintrag aus einem Workflow-Lauf: zur Lauf-Ansicht */
  zeigeLauf?: () => void;
}

interface Eigenschaften {
  eintrag: PostfachEintrag;
  aktionen: PostfachAktionen;
  /** Eine Aktion für diesen Eintrag läuft gerade (Freigeben kann dauern) */
  beschaeftigt: boolean;
  /**
   * Im Chat (E-54): Der Agent wartet auf die Entscheidung. Den Änderungswunsch schreibt David in die
   * Karte (E-55) oder ins normale Eingabefeld – beides geht an den wartenden Agenten.
   */
  imChat?: boolean;
  /** Im Chat: der wirkliche Tool-Aufruf nach der Freigabe (Ergebnis oder Fehler) */
  ausfuehrung?: { erfolgreich: boolean; ergebnis: string };
}

const statusTexte: Record<PostfachStatus, string> = {
  offen: "offen",
  fehlgeschlagen: "Ausführung fehlgeschlagen",
  freigegeben: "freigegeben",
  verworfen: "verworfen",
  aenderung_angefordert: "Änderung angefordert",
  beantwortet: "beantwortet",
  zur_kenntnis: "zur Kenntnis genommen",
};

function artText(eintrag: PostfachEintrag): string {
  if (eintrag.art === "rueckfrage") return "Rückfrage";
  if (eintrag.art === "meldung") return "Meldung";
  return "Freigabe nötig";
}

/** Was Freigeben und Verwerfen bzw. Ablehnen bewirken – je nachdem, wer wartet */
function freigabeHinweis(eintrag: PostfachEintrag, imChat: boolean): string {
  if (eintrag.geplantId !== null) {
    return "Der Lauf einer geplanten Aufgabe wartet: Freigeben führt den Aufruf aus, der Agent macht mit dem Ergebnis weiter. Ablehnen: Der Aufruf unterbleibt, der Agent macht ohne diesen Schritt weiter. Einen Änderungswunsch schreibst du darunter.";
  }
  if (eintrag.workflowLauf !== null) {
    return "Nur dieser Agent im Workflow wartet: Freigeben führt den Aufruf aus, er macht mit dem Ergebnis weiter. Ablehnen: Der Aufruf unterbleibt, der Agent erfährt es und reagiert darauf – der Lauf geht weiter. Einen Änderungswunsch schreibst du darunter.";
  }
  if (imChat) {
    return "Freigeben führt den Aufruf aus. Verwerfen bricht ab. Ein Änderungswunsch – hier oder im Eingabefeld – lässt den Agenten neu vorlegen.";
  }
  return "Freigeben führt den Aufruf aus; danach macht der Agent mit dem Ergebnis weiter, sobald er frei ist. Verwerfen bricht die Aufgabe ab. Bei Änderungswünschen überarbeitet der Agent den Vorschlag.";
}

export function PostfachKarte({ eintrag, aktionen, beschaeftigt, imChat = false, ausfuehrung }: Eigenschaften) {
  const offen = eintrag.status === "offen" || eintrag.status === "fehlgeschlagen";
  // Workflow und geplante Aufgabe: Ablehnen beendet nichts, der Agent reagiert selbst
  const reagiertSelbst = eintrag.workflowLauf !== null || eintrag.geplantId !== null;
  const [antwortOffen, setAntwortOffen] = useState(false);
  const [text, setText] = useState("");

  function schickeAntwort() {
    if (!text.trim()) return;
    aktionen.antworten(text.trim());
    setText("");
    setAntwortOffen(false);
  }

  function verwirf() {
    if (reagiertSelbst) {
      const weiter = eintrag.workflowLauf !== null ? "der Workflow läuft weiter" : "der Lauf geht weiter";
      if (confirm(`Eintrag #${eintrag.nr} ablehnen? Der Agent erfährt es und reagiert darauf; ${weiter}.`)) aktionen.verwerfen();
      return;
    }
    if (confirm(`Eintrag #${eintrag.nr} verwerfen? Die Aufgabe „${eintrag.aufgabeTitel}“ wird damit abgebrochen.`)) aktionen.verwerfen();
  }

  // Bei offenen Freigaben und Rückfragen ist das Antwortfeld immer da, sonst auf Knopfdruck.
  // Im Chat nur beim Vorschlag (E-55); eine Rückfrage beantwortet David im normalen Eingabefeld.
  // Abgeschlossene Workflow-Einträge haben kein Antwortfeld – dort wartet niemand mehr.
  const antwortImmerDa = offen && (imChat ? eintrag.art === "freigabe" : eintrag.art !== "meldung");
  const antwortMoeglich = eintrag.workflowLauf === null || offen;

  // Im Chat zählt, was beim wirklichen Aufruf herauskam; im Postfach das gespeicherte Ergebnis.
  const ergebnis = eintrag.ergebnis ?? (ausfuehrung && eintrag.status === "freigegeben" ? ausfuehrung.ergebnis : null);
  const fehlgeschlagen = eintrag.status === "fehlgeschlagen" || (eintrag.status === "freigegeben" && ausfuehrung?.erfolgreich === false);
  const statusText = imChat && offen ? "wartet auf dich" : fehlgeschlagen ? statusTexte.fehlgeschlagen : statusTexte[eintrag.status];
  const antwortKnopf = eintrag.art === "freigabe" && offen ? "Änderungen anfordern" : "Antworten";

  if (imChat && offen && eintrag.art === "freigabe") {
    return (
      <article className="freigabe-karte">
        <header className="freigabe-kopf">
          <Zeichen name="schild" groesse={15} />
          <span>Freigabe nötig</span>
          <span className="code freigabe-tool">{`${eintrag.server}-${eintrag.tool}`}</span>
          {eintrag.status === "fehlgeschlagen" && <span className="karten-status fehlgeschlagen">Ausführung fehlgeschlagen</span>}
        </header>
        <ArgumenteAnzeige argumente={eintrag.argumente} />
        {ergebnis && fehlgeschlagen && <pre className="fehler-text">{ergebnis}</pre>}
        <div className="freigabe-aktionen">
          <button className="knopf haupt" onClick={aktionen.freigeben} disabled={beschaeftigt}>
            {beschaeftigt ? "Wird ausgeführt …" : eintrag.status === "fehlgeschlagen" ? "Erneut freigeben" : "Freigeben"}
          </button>
          <button className="knopf" onClick={verwirf} disabled={beschaeftigt}>
            {reagiertSelbst ? "Ablehnen" : "Verwerfen"}
          </button>
          <input
            className="freigabe-wunsch"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(taste) => {
              if (taste.key === "Enter") {
                taste.preventDefault();
                schickeAntwort();
              }
            }}
            placeholder="Oder: was soll der Agent ändern? (Enter)"
            disabled={beschaeftigt}
          />
        </div>
        <p className="hinweis">{freigabeHinweis(eintrag, imChat)}</p>
      </article>
    );
  }

  return (
    <article className={`postfach-karte${offen ? " offen" : ""}${imChat ? " im-chat" : ""}`}>
      <header className="karten-kopf">
        <span className="karten-nr">{eintrag.art === "freigabe" ? "Vorschlag " : ""}#{eintrag.nr}</span>
        {(!imChat || offen) && <span className={`karten-art ${eintrag.art}`}>{imChat ? "Freigabe nötig" : artText(eintrag)}</span>}
        <span className={`karten-status ${fehlgeschlagen ? "fehlgeschlagen" : eintrag.status}`}>{statusText}</span>
        {!imChat && <span className="karten-zeit">{new Date(eintrag.erstelltAm).toLocaleString("de-DE")}</span>}
      </header>

      {aktionen.zeigeChat && (
        <button className="karten-chat" onClick={aktionen.zeigeChat} title="Zum Chat">
          Chat: {eintrag.aufgabeTitel}
        </button>
      )}
      {aktionen.zeigeLauf && (
        <button className="karten-chat" onClick={aktionen.zeigeLauf} title="Zur Lauf-Ansicht">
          {eintrag.aufgabeTitel.includes("Lauf #") ? eintrag.aufgabeTitel : `${eintrag.aufgabeTitel} · Lauf #${eintrag.workflowLauf}`}
        </button>
      )}

      {eintrag.art === "rueckfrage" ? (
        <p className="karten-frage">{String((eintrag.argumente as { frage?: string })?.frage ?? "")}</p>
      ) : (
        <>
          <div className="tool-ueberschrift">
            Tool <span className="tool-name">{`${eintrag.server}-${eintrag.tool}`}</span>
          </div>
          <ArgumenteAnzeige argumente={eintrag.argumente} />
        </>
      )}

      {ergebnis && (
        <>
          <div className="tool-ueberschrift">{fehlgeschlagen ? "Fehler bei der Ausführung" : "Ergebnis"}</div>
          <pre>{ergebnis}</pre>
        </>
      )}
      {/* Im Chat steht Davids Antwort schon als Nachricht darunter */}
      {eintrag.antwort && !imChat && (
        <>
          <div className="tool-ueberschrift">Deine Antwort</div>
          <p className="karten-antwort">{eintrag.antwort}</p>
        </>
      )}

      {/* Aktionen */}
      {offen && eintrag.art === "freigabe" && (
        <>
          <div className="knopfreihe">
            <button className="knopf haupt" onClick={aktionen.freigeben} disabled={beschaeftigt}>
              {beschaeftigt ? "Wird ausgeführt …" : eintrag.status === "fehlgeschlagen" ? "Erneut freigeben" : "Freigeben"}
            </button>
            <button className="knopf" onClick={verwirf} disabled={beschaeftigt}>
              {reagiertSelbst ? "Ablehnen" : "Verwerfen"}
            </button>
          </div>
          <p className="hinweis">{freigabeHinweis(eintrag, imChat)}</p>
        </>
      )}
      {offen && eintrag.art === "rueckfrage" && (
        <div className="knopfreihe">
          <button className="knopf" onClick={verwirf} disabled={beschaeftigt}>
            {reagiertSelbst ? "Nicht beantworten" : "Verwerfen (Aufgabe abbrechen)"}
          </button>
        </div>
      )}
      {offen && eintrag.art === "meldung" && (
        <div className="knopfreihe">
          <button className="knopf" onClick={aktionen.zurKenntnis} disabled={beschaeftigt}>
            Zur Kenntnis genommen
          </button>
          {antwortMoeglich && (
            <button className="knopf" onClick={() => setAntwortOffen(true)} disabled={beschaeftigt}>
              Antworten
            </button>
          )}
        </div>
      )}
      {!offen && !antwortOffen && !imChat && antwortMoeglich && (
        <div className="knopfreihe">
          <button className="knopf" onClick={() => setAntwortOffen(true)}>
            Antworten
          </button>
        </div>
      )}

      {(antwortImmerDa || antwortOffen) && (
        <div className="karten-eingabe">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            // Wie im Eingabefeld: Enter schickt ab, Umschalt+Enter macht eine neue Zeile
            onKeyDown={(taste) => {
              if (taste.key === "Enter" && !taste.shiftKey) {
                taste.preventDefault();
                schickeAntwort();
              }
            }}
            rows={2}
            placeholder={eintrag.art === "freigabe" && offen ? "Was soll der Agent ändern?" : "Antwort an den Agenten"}
          />
          <button className="knopf" onClick={schickeAntwort} disabled={!text.trim() || beschaeftigt}>
            {antwortKnopf}
          </button>
        </div>
      )}
    </article>
  );
}
