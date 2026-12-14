// Ein Eintrag im Postfach: was der Agent vorschlägt, fragt oder gemeldet hat, und die passenden Aktionen.
// Unter den Knöpfen steht jeweils, was passiert – damit klar ist, wann die KI wieder ins Spiel kommt.
// Einträge aus Workflows: Es wartet nur die betroffene Aufgabe des Laufs im Aufruf (wie im Chat).
// Ablehnen bricht nirgends ab – der Agent erfährt es und macht ohne den Schritt weiter (E-158).
// Offene Freigaben im Chat zeigt die kompakte FreigabeKarte (E-157), nicht diese Karte.
// Offene Rückfragen zeigen den Fragedialog mit den Vorschlägen des Agenten zum Anklicken (wie im Chat).
import { useState } from "react";
import type { PostfachEintrag, PostfachStatus } from "../../gemeinsam/typen.ts";
import { ArgumenteAnzeige } from "./ArgumenteAnzeige.tsx";
import { FrageDialog } from "./chat/FrageDialog.tsx";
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
}

const statusTexte: Record<PostfachStatus, string> = {
  offen: "offen",
  fehlgeschlagen: "Ausführung fehlgeschlagen",
  freigegeben: "freigegeben",
  verworfen: "abgelehnt",
  aenderung_angefordert: "Änderung angefordert",
  beantwortet: "beantwortet",
  zur_kenntnis: "zur Kenntnis genommen",
};

function artText(eintrag: PostfachEintrag): string {
  if (eintrag.art === "rueckfrage") return "Rückfrage";
  if (eintrag.art === "meldung") return "Meldung";
  return "Freigabe nötig";
}

/** Was Freigeben und Ablehnen bewirken */
function freigabeHinweis(): string {
  return "Freigeben führt den Aufruf aus, der Agent macht mit dem Ergebnis weiter. Ablehnen: Der Aufruf unterbleibt, der Agent macht ohne diesen Schritt weiter. Einen Änderungswunsch schreibst du darunter.";
}

export function PostfachKarte({ eintrag, aktionen, beschaeftigt }: Eigenschaften) {
  const offen = eintrag.status === "offen" || eintrag.status === "fehlgeschlagen";
  const [antwortOffen, setAntwortOffen] = useState(false);
  const [text, setText] = useState("");

  function schickeAntwort() {
    if (!text.trim()) return;
    aktionen.antworten(text.trim());
    setText("");
    setAntwortOffen(false);
  }

  // Ablehnen hält nichts an – deshalb ohne Rückfrage
  const verwirf = aktionen.verwerfen;

  // Bei offenen Freigaben und Rückfragen ist das Antwortfeld immer da, sonst auf Knopfdruck.
  // Abgeschlossene Workflow-Einträge haben kein Antwortfeld – dort wartet niemand mehr.
  // Offene Rückfragen beantwortet der Fragedialog
  const dialog = offen && eintrag.art === "rueckfrage";
  const antwortImmerDa = offen && eintrag.art === "freigabe";
  const antwortMoeglich = eintrag.workflowLauf === null || offen;

  const ergebnis = eintrag.ergebnis;
  const fehlgeschlagen = eintrag.status === "fehlgeschlagen";
  const statusText = statusTexte[eintrag.status];
  const antwortKnopf = eintrag.art === "freigabe" && offen ? "Änderungen anfordern" : "Antworten";

  return (
    <article className={`postfach-karte${offen ? " offen" : ""}`}>
      <header className="karten-kopf">
        <span className="karten-nr">{eintrag.art === "freigabe" ? "Vorschlag " : ""}#{eintrag.nr}</span>
        <span className={`karten-art ${eintrag.art}`}>{artText(eintrag)}</span>
        <span className={`karten-status ${eintrag.status}`}>{statusText}</span>
        <span className="karten-zeit">{new Date(eintrag.erstelltAm).toLocaleString("de-DE")}</span>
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

      {dialog ? (
        <FrageDialog eintrag={eintrag} eingebettet antworten={aktionen.antworten} verwerfen={verwirf} beschaeftigt={beschaeftigt} />
      ) : eintrag.art === "rueckfrage" ? (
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
      {eintrag.antwort && (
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
              Ablehnen
            </button>
          </div>
          <p className="hinweis">{freigabeHinweis()}</p>
        </>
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
      {!offen && !antwortOffen && antwortMoeglich && (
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
