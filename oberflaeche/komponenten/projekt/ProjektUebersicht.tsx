// Mitte der Projektseite (E-175): Name und Beschreibung (Links anklickbar), „Neuer Chat“ und die Chats des
// Projekts. Bearbeiten (Name, Beschreibung, Instructions) als eigene Ansicht – ProjektBearbeiten.
import { useState } from "react";
import type { ProjektAnsicht } from "../../../gemeinsam/projekt.ts";
import type { Aufgabe } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";
import { zeitText } from "../geplant/texte.ts";
import { Markdown } from "../Markdown.tsx";
import { Zeichen } from "../Zeichen.tsx";

interface UebersichtsEigenschaften {
  ansicht: ProjektAnsicht;
  chats: Aufgabe[];
  zeigeChat: (id: string) => void;
  neuerChat: () => void;
}

export function ProjektUebersicht({ ansicht, chats, zeigeChat, neuerChat }: UebersichtsEigenschaften) {
  const { projekt } = ansicht;
  // Neueste zuerst
  const sortiert = [...chats].sort((a, b) => b.erstelltAm.localeCompare(a.erstelltAm));
  return (
    <div className="projekt-mitte-inhalt">
      <h1 className="projekt-titel">{projekt.name}</h1>
      {projekt.beschreibung && (
        <div className="projekt-beschreibung">
          <Markdown text={projekt.beschreibung} />
        </div>
      )}

      <button className="projekt-neuer-chat-feld" onClick={neuerChat} title="Jeder Chat kennt das Gedächtnis des Projekts">
        <Zeichen name="stift" groesse={15} />
        <span>Neuer Chat</span>
      </button>

      {sortiert.length > 0 && (
        <div className="projekt-chatliste">
          {sortiert.map((c) => (
            <button key={c.id} className="projekt-chat" onClick={() => zeigeChat(c.id)}>
              <span className="projekt-chat-titel">{c.titel}</span>
              {c.status === "arbeitet" && <span className="kreisel klein" title="Arbeitet" />}
              {c.status === "wartet" && <span className="roter-punkt" title="Wartet auf dich" />}
              <span className="projekt-chat-zeit">{zeitText(c.erstelltAm)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface BearbeitenEigenschaften {
  ansicht: ProjektAnsicht;
  gespeichert: () => void;
  abbrechen: () => void;
}

/** Name, Beschreibung und Instructions des Projekts */
export function ProjektBearbeiten({ ansicht, gespeichert, abbrechen }: BearbeitenEigenschaften) {
  const { projekt } = ansicht;
  const [entwurf, setEntwurf] = useState({ name: projekt.name, beschreibung: projekt.beschreibung, instructions: projekt.instructions });
  const [fehler, setFehler] = useState<string | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const geaendert = entwurf.name !== projekt.name || entwurf.beschreibung !== projekt.beschreibung || entwurf.instructions !== projekt.instructions;

  async function speichere() {
    setFehler(null);
    setBeschaeftigt(true);
    try {
      await api.aendereProjekt(projekt.id, entwurf);
      gespeichert();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  return (
    <form
      className="projekt-mitte-inhalt agent-felder"
      onSubmit={(e) => {
        e.preventDefault();
        void speichere();
      }}
    >
      {fehler && <div className="fehlerleiste">{fehler}</div>}
      <label>
        <span>Name</span>
        <input value={entwurf.name} onChange={(e) => setEntwurf({ ...entwurf, name: e.target.value })} />
      </label>
      <label title="Steht am Anfang von PROJEKT.md und im Kontext jedes Agenten">
        <span>Beschreibung</span>
        <textarea className="kurz" value={entwurf.beschreibung} onChange={(e) => setEntwurf({ ...entwurf, beschreibung: e.target.value })} placeholder="Worum geht es? Links zu Confluence oder Jira" />
      </label>
      <label title="Gelten für alle Agenten im Projekt, zusätzlich zu ihren eigenen – ab der nächsten Nachricht">
        <span>Instructions</span>
        <textarea value={entwurf.instructions} onChange={(e) => setEntwurf({ ...entwurf, instructions: e.target.value })} placeholder="z. B. Paket, Namensraum, Stil" />
      </label>
      <div className="knopfreihe">
        <span className="leiste-luecke" />
        <button type="button" className="knopf leise" onClick={abbrechen} disabled={beschaeftigt}>
          Abbrechen
        </button>
        <button type="submit" className="knopf haupt" disabled={beschaeftigt || !geaendert || !entwurf.name.trim()}>
          Speichern
        </button>
      </div>
    </form>
  );
}

/** Was jeder Agent im Projekt zusätzlich bekommt – nichts davon ist verborgen (E-114) */
export function ProjektKontext({ ansicht }: { ansicht: ProjektAnsicht }) {
  return (
    <div className="projekt-mitte-inhalt">
      <pre className="fest-text" title="Steht im Systemprompt hinter Auftrag und Instructions des Agenten">
        {ansicht.kontext}
      </pre>
      <div className="projekt-werkzeuge">
        {ansicht.werkzeuge.map((w) => (
          <details key={w.name} className="projekt-werkzeug">
            <summary>
              <Zeichen name="werkzeug" groesse={14} />
              <span className="tool-name">{w.name}</span>
              <span className="projekt-werkzeug-text">{w.beschreibung}</span>
            </summary>
            <pre className="fest-text">{JSON.stringify(w.parameter, null, 2)}</pre>
          </details>
        ))}
      </div>
    </div>
  );
}
