// Chat-Seite: oben Titel, Agent (im laufenden Chat wechselbar, E-56) und Verbrauch; in der Mitte der
// Verlauf, Runde für Runde (E-107); unten die Eingabe mit Modell, Thinking Effort und Context Window
// (E-111) und dem Mikrofon (E-112). Die Liste der Chats steht in der Seitenleiste.
// Vorschläge gibt David hier direkt frei, Rückfragen beantwortet er im Fragedialog (E-52, E-110).
// Jeder Chat läuft für sich – auch während der Agent in einem anderen Chat arbeitet (E-57).
import { useCallback, useEffect, useState } from "react";
import type { AdtEntwurf, Agent, Aufgabe, AufgabenStatus, ModellInfo, PostfachEintrag, VerbrauchSumme, ModellWahl as Wahl } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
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
}

export function ChatSeite({ aufgabe, chatId, neuerChat, chatGeaendert, zeigeLauf }: Eigenschaften) {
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
      .then(({ aufgabe, ereignisse, postfach, verbrauch }) => {
        setEreignisse(ereignisse);
        setEintraege(postfach);
        setStatus(aufgabe.status);
        setVerbrauch(verbrauch);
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

  const agent = agenten.find((a) => a.id === aufgabe?.agentId);

  return (
    <div className="chat-seite">
      <header className="chat-kopf">
        <span className="chat-kopf-titel">{aufgabe?.titel ?? ""}</span>
        <span className="leiste-luecke" />
        {verbrauch && verbrauch.aufrufe > 0 && (
          <span className="leise-text" title={`${verbrauch.aufrufe} Modellaufrufe in diesem Chat`}>
            {tokenText(verbrauch.eingabeTokens + verbrauch.ausgabeTokens)} Tokens · {creditText(verbrauch)}
          </span>
        )}
        {aufgabe && (
          <label className="agent-wahl" title="Agent dieses Chats – wechselbar, gilt ab der nächsten Nachricht">
            <Zeichen name="agent" groesse={14} />
            <select value={aufgabe.agentId} onChange={(e) => void wechsleAgent(e.target.value)}>
              {agenten.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <Zeichen name="pfeil" groesse={11} />
          </label>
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
      />

      <div className="chat-unten">
        {fehler && (
          <div className="fehlerleiste" onClick={() => setFehler(null)}>
            {fehler}
          </div>
        )}
        {sprechen && <SprachPanel key={chatId} aufgabeId={chatId} schliesse={() => setSprechen(false)} />}
        <Eingabefeld
          status={status}
          hinweis={hinweisEingabe}
          sende={sende}
          brecheAb={() => void api.brecheAb(chatId)}
          sprechen={{ aktiv: sprechen, umschalten: () => setSprechen(!sprechen) }}
          leiste={
            aufgabe && <ModellLeiste modelle={modelle} wahl={aufgabe.modellWahl} agent={agent} aendere={(w) => void aendereModell(w)} agentArbeitet={status === "arbeitet"} />
          }
        />
        <div className="eingabe-fuss leise-text">Enter sendet · Umschalt+Enter neue Zeile · Dateien hineinziehen oder einfügen</div>
      </div>
    </div>
  );
}
