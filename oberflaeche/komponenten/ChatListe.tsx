// Die Chats in der Seitenleiste – mit ihren Unter-Chats: Beauftragt der Orchestrator eines Chats andere
// Agenten, hängt jeder beauftragte Agent als Unter-Chat darunter (verschachtelt, wenn ein Beauftragter
// selbst weiter beauftragt). Ein Klick öffnet seinen Verlauf wie einen Chat.
//
// Einklappbar: Von selbst offen ist ein Chat, solange darunter etwas läuft oder wartet oder David gerade
// in diesem Chat bzw. einem seiner Unter-Chats ist. Klappt David selbst auf oder zu, gilt das und bleibt gemerkt (auch nach Neuladen).
// Ein roter Punkt zeigt, wo ein Agent auf David wartet (Freigabe oder Rückfrage) – bei zugeklapptem Chat
// auch, wenn es ein Unter-Chat ist.
import { Fragment, useState } from "react";
import type { Aufgabe, AufgabenStatus } from "../../gemeinsam/typen.ts";
import { Zeichen } from "./Zeichen.tsx";

/** Kurzer Hinweis am Chat für „eingereiht“ und „abgebrochen“ – „arbeitet“ zeigt der Kreisel, „wartet“ der rote Punkt */
const marken: Partial<Record<AufgabenStatus, string>> = {
  eingereiht: "eingereiht",
  abgebrochen: "abgebrochen",
};

const speicherSchluessel = "chat-liste-aufgeklappt";

/** Davids eigene Wahl je Chat: true = auf, false = zu */
function gemerkt(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(speicherSchluessel) ?? "{}");
  } catch {
    return {};
  }
}

interface Eigenschaften {
  aufgaben: Aufgabe[];
  /** Der gewählte Chat – nur hervorgehoben, wenn die Chat-Seite offen ist */
  chatId: string | null;
  chatSeiteOffen: boolean;
  waehleChat: (id: string) => void;
  loescheChat: (aufgabe: Aufgabe) => void;
  /** Unter einem Projekt in der Projektliste: kein eigener Rollbereich, ohne „Noch keine Chats“-Satz */
  eingebettet?: boolean;
}

export function ChatListe({ aufgaben, chatId, chatSeiteOffen, waehleChat, loescheChat, eingebettet }: Eigenschaften) {
  const [wahl, setWahl] = useState(gemerkt);

  // Unter-Chats je Auftraggeber, in der Reihenfolge der Beauftragung (die Liste kommt neueste zuerst)
  const kinder = new Map<string, Aufgabe[]>();
  for (const a of [...aufgaben].reverse()) {
    if (a.auftraggeberId) kinder.set(a.auftraggeberId, [...(kinder.get(a.auftraggeberId) ?? []), a]);
  }
  const oben = aufgaben.filter((a) => !a.auftraggeberId);

  /** Alle Unter-Chats darunter, beliebig tief (gegen Kreise geschützt) */
  function nachfahren(id: string, gesehen = new Set<string>()): Aufgabe[] {
    if (gesehen.has(id)) return [];
    gesehen.add(id);
    return (kinder.get(id) ?? []).flatMap((k) => [k, ...nachfahren(k.id, gesehen)]);
  }

  /** Der oberste Chat über `id` (bei einem Chat er selbst) */
  function stammVon(id: string | null): string | null {
    const gesehen = new Set<string>();
    let aufgabe = aufgaben.find((a) => a.id === id);
    while (aufgabe?.auftraggeberId && !gesehen.has(aufgabe.id)) {
      gesehen.add(aufgabe.id);
      aufgabe = aufgaben.find((a) => a.id === aufgabe!.auftraggeberId);
    }
    return aufgabe?.id ?? null;
  }
  const offenerStamm = stammVon(chatId);

  function umschalten(id: string, offen: boolean) {
    const neu = { ...wahl, [id]: !offen };
    setWahl(neu);
    localStorage.setItem(speicherSchluessel, JSON.stringify(neu));
  }

  // Eine Funktion, keine eigene Komponente: Sie lebt nur in dieser Liste und braucht deren Zustand
  function zeile(aufgabe: Aufgabe, tiefe: number, stamm: string) {
    const darunter = nachfahren(aufgabe.id);
    const direkt = kinder.get(aufgabe.id) ?? [];
    const imGang = darunter.some((k) => k.status === "arbeitet" || k.status === "wartet" || k.status === "eingereiht");
    const offen = wahl[aufgabe.id] ?? (imGang || stamm === offenerStamm);
    // Zugeklappt verrät der Chat, was darunter los ist
    const wartet = aufgabe.status === "wartet" || (!offen && darunter.some((k) => k.status === "wartet"));
    const arbeitet = aufgabe.status === "arbeitet" || (!offen && darunter.some((k) => k.status === "arbeitet"));
    const unterChat = tiefe > 0;

    return (
      <Fragment key={aufgabe.id}>
        <div
          className={`chat-eintrag${chatSeiteOffen && aufgabe.id === chatId ? " aktiv" : ""}${unterChat ? " unter-chat" : ""}`}
          style={unterChat ? { ["--tiefe" as string]: String(tiefe) } : undefined}
        >
          <button className="chat-auswahl" onClick={() => waehleChat(aufgabe.id)} title={unterChat ? `${aufgabe.titel} – Unter-Chat (beauftragter Agent)` : aufgabe.titel}>
            {unterChat && <Zeichen name="agent" groesse={12} />}
            <span className="chat-titel">{aufgabe.titel}</span>
            {arbeitet && <span className="kreisel klein" title="Agent arbeitet" />}
            {wartet && <span className="roter-punkt" title="Wartet auf deine Freigabe oder Antwort" aria-label="wartet auf dich" />}
            {marken[aufgabe.status] && <span className={`status-marke ${aufgabe.status}`}>{marken[aufgabe.status]}</span>}
          </button>
          {direkt.length > 0 && (
            <button
              className={`chat-aufklapper${offen ? " offen" : ""}`}
              onClick={() => umschalten(aufgabe.id, offen)}
              title={offen ? "Unter-Chats zuklappen" : `${darunter.length} Unter-Chat${darunter.length === 1 ? "" : "s"} aufklappen`}
              aria-expanded={offen}
            >
              {!offen && <span className="chat-anzahl">{darunter.length}</span>}
              <Zeichen name="pfeil" groesse={12} />
            </button>
          )}
          {!unterChat && aufgabe.status !== "arbeitet" && (
            <button className="chat-loeschen" onClick={() => loescheChat(aufgabe)} title="Chat löschen (mit seinen Unter-Chats)" aria-label="Chat löschen">
              <Zeichen name="papierkorb" groesse={14} />
            </button>
          )}
        </div>
        {offen && direkt.map((k) => zeile(k, tiefe + 1, stamm))}
      </Fragment>
    );
  }

  return (
    <div className={eingebettet ? "chat-liste eingebettet" : "chat-liste"}>
      {oben.length === 0 && <p className="leise-text nav-leer">{eingebettet ? "Noch keine Chats im Projekt." : "Noch keine Chats."}</p>}
      {oben.map((aufgabe) => zeile(aufgabe, 0, aufgabe.id))}
    </div>
  );
}
