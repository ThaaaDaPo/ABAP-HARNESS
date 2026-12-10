// Chat-Seite: oben Titel und Verbrauch; in der Mitte der Verlauf, Runde für Runde (E-107); unten die
// Eingabe mit Agent (im laufenden Chat wechselbar, E-56), Modell, Thinking Effort und Context Window
// (E-111) und dem Mikrofon (E-112). Die Liste der Chats steht in der Seitenleiste.
// Vorschläge gibt David hier direkt frei, Rückfragen beantwortet er im Fragedialog (E-52, E-110).
// Jeder Chat läuft für sich – auch während der Agent in einem anderen Chat arbeitet (E-57). Wechselt David
// zurück, liefert der Server mit dem Verlauf, was gerade live mitläuft (Text, Denken, aktuelle Aktion).
//
// Unter-Chats (ein Orchestrator hat den Agenten beauftragt) zeigt dieselbe Seite: Verlauf, Freigaben und
// Abbrechen gehen, schreiben nicht – Nachrichten an den beauftragten Agenten laufen über seinen Auftraggeber.
//
// Chats in Projekten zeigen oben das Projekt (Klick öffnet die Projektseite) und „Stand sichern“: Der Agent
// trägt ins Projektgedächtnis ein, was ein neuer Chat wissen muss – danach lässt sich kurz und günstig neu anfangen.
import { useCallback, useEffect, useState } from "react";
import type { Projekt } from "../../gemeinsam/projekt.ts";
import type { AdtEntwurf, Agent, Aufgabe, AufgabenStatus, ModellInfo, PostfachEintrag, VerbrauchSumme, ModellWahl as Wahl } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { AgentWahl } from "../komponenten/chat/AgentWahl.tsx";
import { ModellLeiste } from "../komponenten/chat/ModellLeiste.tsx";
import type { AnzeigeEreignis } from "../komponenten/chat/runden.ts";
import { SprachPanel } from "../komponenten/chat/SprachPanel.tsx";
import { Eingabefeld } from "../komponenten/Eingabefeld.tsx";
import type { PostfachAktionen } from "../komponenten/PostfachKarte.tsx";
import { Verlauf } from "../komponenten/Verlauf.tsx";
import { Zeichen } from "../komponenten/Zeichen.tsx";
import { useGebuendelt } from "../live/useGebuendelt.ts";
import { useLiveEreignisse } from "../live/useLiveEreignisse.ts";
import { tokenText, creditText } from "../verbrauch-text.ts";
import { alsBase64 } from "../dateien-lesen.ts";

interface Eigenschaften {
  /** Der gewählte Chat aus der Liste in der Seitenleiste (kann kurz fehlen, bis die Liste geladen ist) */
  aufgabe: Aufgabe | null;
  chatId: string | null;
  neuerChat: () => void;
  /** Agent oder Modell geändert – die Seitenleiste hält die Liste */
  chatGeaendert: (aufgabe: Aufgabe) => void;
  zeigeLauf: (nr: number) => void;
  /** Zu einem anderen Chat, z. B. vom Unter-Chat zum Auftraggeber */
  zeigeChat: (id: string) => void;
  /** Bei Unter-Chats: wer den Agenten beauftragt hat */
  auftraggeber: Aufgabe | null;
  /** Das Projekt des Chats, sonst null */
  projekt: Projekt | null;
  zeigeProjekt: (id: string) => void;
}

/** Was „Stand sichern“ schickt – steht wie jede Nachricht im Verlauf */
const standSichernText =
  "Bitte sichere den Stand im Projektgedächtnis: Trag ein, was in diesem Chat entschieden, geklärt oder erledigt wurde " +
  "(entscheidungen.md, offene-fragen.md, sap-objekte.md, notizen/), und aktualisiere in PROJEKT.md „Aktueller Stand“ und „Nächste Schritte“ – " +
  "so, dass ein neuer Chat ohne diesen Verlauf weitermachen kann. Antworte danach kurz, was du eingetragen hast.";

export function ChatSeite({ aufgabe, chatId, neuerChat, chatGeaendert, zeigeLauf, zeigeChat, auftraggeber, projekt, zeigeProjekt }: Eigenschaften) {
  const [ereignisse, setEreignisse] = useState<AnzeigeEreignis[]>([]);
  const [laufenderText, setLaufenderText] = useState("");
  const [denkText, setDenkText] = useState("");
  const [absicht, setAbsicht] = useState("");
  const [status, setStatus] = useState<AufgabenStatus>("bereit");
  const [fehler, setFehler] = useState<string | null>(null);
  const [modelle, setModelle] = useState<ModellInfo[]>([]);
  /** Vorschläge und Rückfragen des gewählten Chats */
  const [eintraege, setEintraege] = useState<PostfachEintrag[]>([]);
  const [beschaeftigt, setBeschaeftigt] = useState<number | null>(null);
  const [agenten, setAgenten] = useState<Agent[]>([]);
  /** Objekte mit ungespeicherten Änderungen im Arbeitsordner des Chats */
  const [entwuerfe, setEntwuerfe] = useState<AdtEntwurf[]>([]);
  /** Was der gewählte Chat bisher verbraucht hat */
  const [verbrauch, setVerbrauch] = useState<VerbrauchSumme | null>(null);
  /** Was die laufende Antwort bisher verbraucht hat (live, bis die Summe im Verlauf steht) */
  const [laufVerbrauch, setLaufVerbrauch] = useState<VerbrauchSumme | null>(null);
  const [sprechen, setSprechen] = useState(false);

  // Modelle und Agenten ändern sich nicht, während die Seite offen ist; einmal laden reicht.
  useEffect(() => {
    api.holeModelle().then(setModelle).catch((e) => setFehler(`Modelle: ${e.message}`));
    api.holeAgenten().then(setAgenten).catch((e) => setFehler(`Agenten: ${e.message}`));
  }, []);

  const ladeEntwuerfe = useGebuendelt(() => {
    // Ohne ADT-Anbindung gibt es keine Entwürfe – ein Fehler hier ist kein Fehler für David
    if (chatId) api.holeEntwuerfe(chatId).then(setEntwuerfe).catch(() => setEntwuerfe([]));
  }, 300);

  // Beim Wechsel des Chats den gespeicherten Verlauf laden; ein Gespräch gehört zu genau einem Chat
  useEffect(() => {
    setEreignisse([]);
    setEintraege([]);
    setEntwuerfe([]);
    setLaufenderText("");
    setDenkText("");
    setAbsicht("");
    setFehler(null);
    setVerbrauch(null);
    setLaufVerbrauch(null);
    setSprechen(false);
    if (!chatId) return;
    api
      .holeAufgabe(chatId)
      .then(({ aufgabe, ereignisse, postfach, verbrauch, live }) => {
        setEreignisse(ereignisse);
        setEintraege(postfach);
        setStatus(aufgabe.status);
        setVerbrauch(verbrauch);
        // Läuft der Chat gerade, steht hier, was bisher nur live kam – so geht es nahtlos weiter
        if (live) {
          setLaufenderText(live.text);
          setDenkText(live.denken);
          setAbsicht(live.absicht);
          setLaufVerbrauch(live.verbrauch);
        }
        if (aufgabe.status !== "arbeitet") ladeEntwuerfe();
      })
      .catch((e) => setFehler(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId]);

  const ladeEintraege = useCallback(() => {
    if (!chatId) return;
    api.holePostfachDerAufgabe(chatId).then(setEintraege).catch((e) => setFehler(e.message));
  }, [chatId]);

  const ladeVerbrauch = useGebuendelt(() => {
    if (chatId) api.holeVerbrauchDesChats(chatId).then(setVerbrauch).catch(() => {});
  }, 1000);

  // Live-Ereignisse in die Anzeige übernehmen
  useLiveEreignisse(chatId, (ereignis) => {
    // Neue Vorschläge, Freigaben und Statuswechsel (z. B. Rückfrage beantwortet) ändern die Karten
    if (ereignis.art === "postfach" || ereignis.art === "postfach_aktion" || ereignis.art === "status") ladeEintraege();
    // Nach jedem Modellaufruf und am Ende eines Laufs: Summe des Chats neu laden
    if (ereignis.art === "lauf_verbrauch" || ereignis.art === "verbrauch_bisher") ladeVerbrauch();
    // Gespeichert, aktiviert, zurückgenommen: Entwürfe neu ermitteln
    if (ereignis.art.startsWith("adt_")) ladeEntwuerfe();
    switch (ereignis.art) {
      case "verbrauch_bisher": {
        const { art: _art, ...summe } = ereignis;
        setLaufVerbrauch(summe);
        break;
      }
      case "agent_schreibt":
        setLaufenderText((bisher) => bisher + ereignis.textTeil);
        break;
      case "agent_denkt":
        setDenkText((bisher) => bisher + ereignis.textTeil);
        break;
      case "absicht":
        setAbsicht(ereignis.text);
        break;
      case "status":
        setStatus(ereignis.status);
        if (ereignis.status !== "arbeitet") {
          setLaufenderText("");
          setDenkText("");
          setAbsicht("");
          ladeEntwuerfe();
        }
        if (ereignis.status !== "arbeitet" && ereignis.status !== "wartet") setLaufVerbrauch(null);
        break;
      default:
        if (ereignis.art === "lauf_verbrauch") setLaufVerbrauch(null);
        // Ein fertiger Gedanke bzw. eine fertige Nachricht ersetzt, was bis dahin live mitlief
        if (ereignis.art === "gedanke") setDenkText("");
        if (ereignis.art === "agent_nachricht") setLaufenderText("");
        // Der Zeitpunkt ist nur für die Dauer im Prozess – gespeichert wird er nicht
        setEreignisse((bisher) => [...bisher, { ...ereignis, zeitpunkt: new Date().toISOString() }]);
    }
  });

  async function aendereModell(wahl: Wahl) {
    if (!chatId) return;
    setFehler(null);
    try {
      chatGeaendert(await api.setzeModellWahl(chatId, wahl));
    } catch (e) {
      setFehler((e as Error).message);
    }
  }

  async function wechsleAgent(agentId: string) {
    if (!chatId) return;
    setFehler(null);
    try {
      chatGeaendert(await api.setzeAgentDesChats(chatId, agentId));
    } catch (e) {
      setFehler((e as Error).message);
    }
  }

  /** Aktion an einem Vorschlag im Chat; danach zeigen die Karten den neuen Stand. */
  async function handle(nr: number, aktion: () => Promise<unknown>) {
    setBeschaeftigt(nr);
    setFehler(null);
    try {
      await aktion();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(null);
      ladeEintraege();
    }
  }

  const aktionen = (eintrag: PostfachEintrag): PostfachAktionen => ({
    freigeben: () => handle(eintrag.nr, () => api.freigeben(eintrag.nr)),
    verwerfen: () => handle(eintrag.nr, () => api.verwerfen(eintrag.nr)),
    zurKenntnis: () => handle(eintrag.nr, () => api.zurKenntnis(eintrag.nr)),
    antworten: (text) => handle(eintrag.nr, () => api.antworten(eintrag.nr, text)),
  });

  const offene = eintraege.filter((e) => e.status === "offen" || e.status === "fehlgeschlagen");
  const hinweisEingabe = offene.some((e) => e.art === "rueckfrage")
    ? "Oder hier frei antworten …"
    : offene.some((e) => e.art === "freigabe")
      ? "Änderungswunsch zum Vorschlag – oder oben freigeben bzw. verwerfen"
      : undefined;

  /** True, wenn der Server die Nachricht angenommen hat (dann leert sich das Eingabefeld) */
  async function sende(text: string, dateien: File[]): Promise<boolean> {
    if (!chatId) return false;
    setFehler(null);
    try {
      await api.sendeNachricht(chatId, text, await Promise.all(dateien.map(alsBase64)));
      return true;
    } catch (e) {
      setFehler((e as Error).message);
      return false;
    }
  }

  const unterChat = !!aufgabe?.auftraggeberId;

  if (!chatId) {
    return (
      <div className="chat-seite">
        <div className="chat-leer">
          <h1>Was steht an?</h1>
          <button className="knopf haupt" onClick={neuerChat}>
            <Zeichen name="stift" /> Neuer Chat
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="chat-seite">
      <header className="chat-kopf">
        {projekt && (
          <button className="knopf-klein projekt-marke" onClick={() => zeigeProjekt(projekt.id)} title="Zur Projektseite (Gedächtnis, Quellen, Links)">
            <Zeichen name="ordner" groesse={12} /> {projekt.name}
          </button>
        )}
        <span className="chat-kopf-titel">{aufgabe?.titel ?? ""}</span>
        {unterChat && auftraggeber && (
          <button className="knopf-klein" onClick={() => zeigeChat(auftraggeber.id)} title={`Zum Auftraggeber: ${auftraggeber.titel}`}>
            Auftrag von „{auftraggeber.titel}“
          </button>
        )}
        <span className="leiste-luecke" />
        {projekt && !unterChat && (
          <button
            className="knopf-klein"
            disabled={status === "arbeitet" || status === "eingereiht"}
            onClick={() => void sende(standSichernText, [])}
            title="Der Agent trägt ins Projektgedächtnis ein, was ein neuer Chat wissen muss. Danach kannst du einen neuen, kurzen Chat anfangen."
          >
            Stand sichern
          </button>
        )}
        {verbrauch && verbrauch.aufrufe > 0 && (
          <span className="leise-text" title={`${verbrauch.aufrufe} Modellaufrufe in diesem Chat`}>
            {tokenText(verbrauch.eingabeTokens + verbrauch.ausgabeTokens)} Tokens · {creditText(verbrauch)}
          </span>
        )}
      </header>

      <Verlauf
        aufgabeId={chatId}
        ereignisse={ereignisse}
        laufenderText={laufenderText}
        denkText={denkText}
        absicht={absicht}
        laufVerbrauch={laufVerbrauch}
        status={status}
        eintraege={eintraege}
        aktionen={aktionen}
        beschaeftigt={beschaeftigt}
        zeigeLauf={zeigeLauf}
        entwuerfe={entwuerfe}
        aenderungenGeaendert={ladeEntwuerfe}
        zeigeChat={zeigeChat}
      />

      <div className="chat-unten">
        {fehler && (
          <div className="fehlerleiste" onClick={() => setFehler(null)}>
            {fehler}
          </div>
        )}
        {unterChat ? (
          <div className="unter-chat-leiste">
            <Zeichen name="agent" groesse={15} />
            <span>
              Unter-Chat: Diesen Agenten hat {auftraggeber ? `„${auftraggeber.titel}“` : "ein Orchestrator"} beauftragt. Schreiben geht über den
              Auftraggeber; Freigaben und Abbrechen gehen auch hier.
            </span>
            <span className="leiste-luecke" />
            {(status === "arbeitet" || status === "wartet" || status === "eingereiht") && (
              <button className="knopf" onClick={() => void api.brecheAb(chatId).catch((e) => setFehler(e.message))} title="Nur diesen Auftrag abbrechen – der Auftraggeber macht ohne ihn weiter">
                <Zeichen name="stopp" groesse={12} /> Abbrechen
              </button>
            )}
            {auftraggeber && (
              <button className="knopf" onClick={() => zeigeChat(auftraggeber.id)}>
                Zum Auftraggeber
              </button>
            )}
          </div>
        ) : (
          <>
            {sprechen && <SprachPanel key={`sprechen-${chatId}`} aufgabeId={chatId} schliesse={() => setSprechen(false)} />}
            {/* Eigener key je Chat (Entwurf je Chat) – nicht derselbe wie beim Sprach-Panel daneben, sonst
                verliert React die Zuordnung und das Panel bleibt stehen */}
            <Eingabefeld
              key={`eingabe-${chatId}`}
              chatId={chatId}
              status={status}
              hinweis={hinweisEingabe}
              sende={sende}
              brecheAb={() => void api.brecheAb(chatId)}
              sprechen={{ aktiv: sprechen, umschalten: () => setSprechen(!sprechen) }}
              leiste={
                aufgabe && (
                  <>
                    <AgentWahl agenten={agenten} agentId={aufgabe.agentId} waehle={(id) => void wechsleAgent(id)} agentArbeitet={status === "arbeitet"} />
                    <ModellLeiste modelle={modelle} wahl={aufgabe.modellWahl} aendere={(w) => void aendereModell(w)} agentArbeitet={status === "arbeitet"} />
                  </>
                )
              }
            />
          </>
        )}
        {!unterChat && <div className="eingabe-fuss leise-text">Enter sendet · Umschalt+Enter neue Zeile · Dateien hineinziehen oder einfügen</div>}
      </div>
    </div>
  );
}
