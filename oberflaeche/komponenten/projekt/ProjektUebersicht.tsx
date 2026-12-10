// Übersicht eines Projekts: Name, Beschreibung und Projekt-Instructions (bearbeitbar), die Chats
// und – damit nichts verborgen bleibt (E-114) – was jeder Agent im Projekt zusätzlich bekommt.
import { useState } from "react";
import type { ProjektAnsicht } from "../../../gemeinsam/projekt.ts";
import type { Aufgabe } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";
import { Zeichen } from "../Zeichen.tsx";

interface Eigenschaften {
  ansicht: ProjektAnsicht;
  chats: Aufgabe[];
  geaendert: () => void;
  loesche: () => void;
  zeigeChat: (id: string) => void;
  neuerChat: () => void;
}

export function ProjektUebersicht({ ansicht, chats, geaendert, loesche, zeigeChat, neuerChat }: Eigenschaften) {
  const { projekt } = ansicht;
  const [entwurf, setEntwurf] = useState<{ name: string; beschreibung: string; instructions: string } | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  async function speichere() {
    if (!entwurf) return;
    setFehler(null);
    try {
      await api.aendereProjekt(projekt.id, entwurf);
      setEntwurf(null);
      geaendert();
    } catch (e) {
      setFehler((e as Error).message);
    }
  }

  return (
    <>
      <div className="server-kopf">
        <h2>{projekt.name}</h2>
        <div className="knopfreihe">
          {!entwurf && (
            <button className="knopf" onClick={() => setEntwurf({ name: projekt.name, beschreibung: projekt.beschreibung, instructions: projekt.instructions })}>
              Bearbeiten
            </button>
          )}
          <button className="knopf" onClick={loesche}>
            Löschen
          </button>
        </div>
      </div>
      {fehler && <div className="fehlerleiste">{fehler}</div>}

      {entwurf ? (
        <form
          className="formular"
          onSubmit={(e) => {
            e.preventDefault();
            void speichere();
          }}
        >
          <label>
            Name
            <input value={entwurf.name} onChange={(e) => setEntwurf({ ...entwurf, name: e.target.value })} />
          </label>
          <label>
            Beschreibung
            <textarea className="lesbar" rows={4} value={entwurf.beschreibung} onChange={(e) => setEntwurf({ ...entwurf, beschreibung: e.target.value })} />
          </label>
          <label>
            Instructions für das Projekt
            <span className="hinweis">Gelten für alle Agenten im Projekt, zusätzlich zu ihren eigenen. Wirkt ab der nächsten Nachricht in jedem Chat des Projekts.</span>
            <textarea rows={6} value={entwurf.instructions} onChange={(e) => setEntwurf({ ...entwurf, instructions: e.target.value })} />
          </label>
          <div className="knopfreihe">
            <button type="submit" className="knopf haupt" disabled={!entwurf.name.trim()}>
              Speichern
            </button>
            <button type="button" className="knopf" onClick={() => setEntwurf(null)}>
              Verwerfen
            </button>
          </div>
        </form>
      ) : (
        <>
          {projekt.beschreibung ? <p className="projekt-beschreibung">{projekt.beschreibung}</p> : <p className="leer">Keine Beschreibung.</p>}
          {projekt.instructions && (
            <details className="parameter">
              <summary>Instructions für das Projekt</summary>
              <pre className="fest-text">{projekt.instructions}</pre>
            </details>
          )}
        </>
      )}

      <div className="feld">
        <div className="knopfreihe">
          <h3>Chats</h3>
          <span className="leiste-luecke" />
          <button className="knopf haupt klein" onClick={neuerChat}>
            <Zeichen name="stift" groesse={13} /> Neuer Chat
          </button>
        </div>
        <span className="hinweis">Jeder Chat kennt das Gedächtnis des Projekts. Lieber mehrere kurze Chats als einen langen – vorher „Stand sichern“.</span>
        {chats.length === 0 && <span className="leer">Noch keine Chats im Projekt.</span>}
        {chats.map((c) => (
          <button key={c.id} className="listen-eintrag" onClick={() => zeigeChat(c.id)}>
            <Zeichen name="chat" groesse={13} />
            <span className="chat-titel">{c.titel}</span>
            {c.status === "arbeitet" && <span className="kreisel klein" />}
            {c.status === "wartet" && <span className="roter-punkt" />}
            <span className="leise-text">{new Date(c.erstelltAm).toLocaleDateString("de-DE")}</span>
          </button>
        ))}
      </div>

      <details className="feld">
        <summary className="feld-titel">Was jeder Agent im Projekt zusätzlich bekommt</summary>
        <span className="hinweis">
          Hinter Auftrag und Instructions des Agenten im Systemprompt – hier mit allen Projekt-Werkzeugen; welche ein Agent hat, steht auf der Agenten-Seite.
          Andere Dateien liest der Agent nur bei Bedarf. Im Chat steht der Text unter der ersten Nachricht einer Sitzung.
        </span>
        <pre className="fest-text">{ansicht.kontext}</pre>
        <span className="feld-titel">Projekt-Werkzeuge</span>
        <table className="tabelle">
          <tbody>
            {ansicht.werkzeuge.map((w) => (
              <tr key={w.name}>
                <td className="tool-name">{w.name}</td>
                <td>
                  {w.beschreibung}
                  <details className="parameter">
                    <summary>Argumente</summary>
                    <pre>{JSON.stringify(w.parameter, null, 2)}</pre>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
