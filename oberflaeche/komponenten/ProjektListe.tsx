// Die Projekte in der Seitenleiste (Umschalter „Projekte“). Ein Klick auf den Namen öffnet die Projektseite;
// darunter, einklappbar, die Chats des Projekts samt Unter-Chats – dieselbe Liste wie bei den Chats.
// Von selbst offen ist das Projekt, das gerade offen ist bzw. zu dem der offene Chat gehört, und eins, in dem
// gerade ein Agent arbeitet oder wartet. Klappt David selbst auf oder zu, gilt das und bleibt gemerkt.
import { Fragment, useState } from "react";
import type { Projekt } from "../../gemeinsam/projekt.ts";
import type { Aufgabe } from "../../gemeinsam/typen.ts";
import { ChatListe } from "./ChatListe.tsx";
import { Zeichen } from "./Zeichen.tsx";

const speicherSchluessel = "projekt-liste-aufgeklappt";

function gemerkt(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(speicherSchluessel) ?? "{}");
  } catch {
    return {};
  }
}

interface Eigenschaften {
  projekte: Projekt[];
  /** Alle Chats mit Projekt (auch Unter-Chats) */
  aufgaben: Aufgabe[];
  /** Offene Projektseite */
  projektId: string | null;
  projektSeiteOffen: boolean;
  chatId: string | null;
  chatSeiteOffen: boolean;
  waehleProjekt: (id: string) => void;
  waehleChat: (id: string) => void;
  neuerChat: (projektId: string) => void;
  loescheChat: (aufgabe: Aufgabe) => void;
}

export function ProjektListe(e: Eigenschaften) {
  const [wahl, setWahl] = useState(gemerkt);
  const offenerChat = e.aufgaben.find((a) => a.id === e.chatId);

  function umschalten(id: string, offen: boolean) {
    const neu = { ...wahl, [id]: !offen };
    setWahl(neu);
    localStorage.setItem(speicherSchluessel, JSON.stringify(neu));
  }

  if (e.projekte.length === 0) return <p className="leise-text nav-leer">Noch keine Projekte.</p>;

  return (
    <div className="chat-liste">
      {e.projekte.map((projekt) => {
        const chats = e.aufgaben.filter((a) => a.projektId === projekt.id);
        const imGang = chats.some((a) => a.status === "arbeitet" || a.status === "wartet" || a.status === "eingereiht");
        const aktuell = (e.projektSeiteOffen && e.projektId === projekt.id) || offenerChat?.projektId === projekt.id;
        const offen = wahl[projekt.id] ?? (aktuell || imGang);
        const wartet = !offen && chats.some((a) => a.status === "wartet");
        const arbeitet = !offen && chats.some((a) => a.status === "arbeitet");
        const anzahl = chats.filter((a) => !a.auftraggeberId).length;
        return (
          <Fragment key={projekt.id}>
            <div className={`chat-eintrag projekt-eintrag${e.projektSeiteOffen && e.projektId === projekt.id ? " aktiv" : ""}`}>
              <button className="chat-auswahl" onClick={() => e.waehleProjekt(projekt.id)} title={projekt.beschreibung || projekt.name}>
                <Zeichen name="ordner" groesse={14} />
                <span className="chat-titel">{projekt.name}</span>
                {arbeitet && <span className="kreisel klein" title="Ein Agent arbeitet im Projekt" />}
                {wartet && <span className="roter-punkt" title="Ein Agent im Projekt wartet auf dich" aria-label="wartet auf dich" />}
              </button>
              <button className="chat-loeschen projekt-neuer-chat" onClick={() => e.neuerChat(projekt.id)} title="Neuer Chat in diesem Projekt" aria-label="Neuer Chat im Projekt">
                <Zeichen name="plus" groesse={14} />
              </button>
              <button
                className={`chat-aufklapper${offen ? " offen" : ""}`}
                onClick={() => umschalten(projekt.id, offen)}
                title={offen ? "Chats zuklappen" : `${anzahl} Chat${anzahl === 1 ? "" : "s"} aufklappen`}
                aria-expanded={offen}
              >
                {!offen && anzahl > 0 && <span className="chat-anzahl">{anzahl}</span>}
                <Zeichen name="pfeil" groesse={12} />
              </button>
            </div>
            {offen && (
              <div className="projekt-chats">
                <ChatListe aufgaben={chats} chatId={e.chatId} chatSeiteOffen={e.chatSeiteOffen} waehleChat={e.waehleChat} loescheChat={e.loescheChat} eingebettet />
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
