// Rahmen der Anwendung: Seitenleiste links (Seiten und Chats), gewählte Seite rechts.
// Der gewählte Chat, die Liste der Chats und der gewählte Workflow-Lauf stehen hier und nicht in den
// Seiten, damit Seitenleiste, Postfach und Chat direkt zu einem Chat bzw. Lauf springen können.
import { useCallback, useEffect, useState } from "react";
import type { Aufgabe, StatusAntwort } from "../gemeinsam/typen.ts";
import * as api from "./api.ts";
import { Navigation, type SeitenName } from "./komponenten/Navigation.tsx";
import { benachrichtige } from "./live/benachrichtigung.ts";
import { useUebersicht } from "./live/useUebersicht.ts";
import { AgentenSeite } from "./seiten/AgentenSeite.tsx";
import { ChatSeite } from "./seiten/ChatSeite.tsx";
import { EinrichtungSeite } from "./seiten/EinrichtungSeite.tsx";
import { InstructionsSeite } from "./seiten/InstructionsSeite.tsx";
import { McpSeite } from "./seiten/McpSeite.tsx";
import { PostfachSeite } from "./seiten/PostfachSeite.tsx";
import { VerbrauchSeite } from "./seiten/VerbrauchSeite.tsx";
import { WorkflowsSeite } from "./seiten/WorkflowsSeite.tsx";

/** Leere Chats heißen so – die löscht man ohne Rückfrage */
const leererTitel = "Neuer Chat";

export function Anwendung() {
  const [seite, setSeite] = useState<SeitenName>("chat");
  const [chatId, setChatId] = useState<string | null>(null);
  const [aufgaben, setAufgaben] = useState<Aufgabe[]>([]);
  const [laufNr, setLaufNr] = useState<number | null>(null);
  const [status, setStatus] = useState<StatusAntwort | null>(null);
  const [offenImPostfach, setOffenImPostfach] = useState(0);
  const [offeneLaeufe, setOffeneLaeufe] = useState(0);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    api.holeStatus().then(setStatus).catch(() => setStatus(null));
  }, []);

  // Titel und Status aller Chats aktuell halten – der Agent arbeitet auch in anderen Chats
  const ladeChats = useCallback(() => {
    api.holeAufgaben().then(setAufgaben).catch((e: Error) => setFehler(e.message));
  }, []);
  useEffect(ladeChats, [ladeChats]);
  useUebersicht("aufgaben", ladeChats);

  const zaehle = useCallback(() => {
    api.holeAnzahlOffen().then(({ anzahl }) => setOffenImPostfach(anzahl)).catch(() => {});
  }, []);
  useEffect(zaehle, [zaehle]);
  useUebersicht("postfach", zaehle);

  // Workflow-Läufe: Zähler (wartet oder unterbrochen) und Benachrichtigung bei jedem Statuswechsel
  const zaehleLaeufe = useCallback(() => {
    api.holeAnzahlOffeneLaeufe().then(({ anzahl }) => setOffeneLaeufe(anzahl)).catch(() => {});
  }, []);
  useEffect(zaehleLaeufe, [zaehleLaeufe]);
  useUebersicht("lauf_status", (ereignis) => {
    zaehleLaeufe();
    if (ereignis) benachrichtige(ereignis, zeigeLauf);
  });

  function zeigeChat(id: string | null) {
    setChatId(id);
    setSeite("chat");
  }

  function zeigeLauf(nr: number) {
    setLaufNr(nr);
    setSeite("workflows");
  }

  async function neuerChat() {
    setFehler(null);
    try {
      // Der neue Chat bekommt den Agenten des gerade offenen Chats – meist will man mit ihm weitermachen.
      // Aus einem Unter-Chat heraus nicht: Der beauftragte Agent ist selten der, mit dem David reden will.
      const offen = aufgaben.find((a) => a.id === chatId);
      const aufgabe = await api.legeAufgabeAn(offen && !offen.auftraggeberId ? offen.agentId : undefined);
      ladeChats();
      zeigeChat(aufgabe.id);
    } catch (e) {
      setFehler((e as Error).message);
    }
  }

  async function loescheChat(aufgabe: Aufgabe) {
    if (aufgabe.titel !== leererTitel && !confirm(`Chat „${aufgabe.titel}“ löschen? Verlauf, offene Postfach-Einträge und der Arbeitsordner mit angehängten Dateien gehen verloren.`)) return;
    try {
      await api.loescheAufgabe(aufgabe.id);
      // Mit dem Chat gehen seine Unter-Chats – war einer davon offen, ist er weg
      if (chatId && gehoertZu(chatId, aufgabe.id)) setChatId(null);
      ladeChats();
    } catch (e) {
      setFehler((e as Error).message);
    }
  }

  /** Ist `id` der Chat `wurzel` selbst oder einer seiner Unter-Chats? */
  function gehoertZu(id: string, wurzel: string): boolean {
    for (let a = aufgaben.find((x) => x.id === id); a; a = aufgaben.find((x) => x.id === a!.auftraggeberId)) {
      if (a.id === wurzel) return true;
      if (!a.auftraggeberId) return false;
    }
    return false;
  }

  /** Agent oder Modell im Chat geändert: Liste gleich nachziehen */
  function chatGeaendert(geaendert: Aufgabe) {
    setAufgaben((liste) => liste.map((a) => (a.id === geaendert.id ? geaendert : a)));
  }

  const offenerChat = aufgaben.find((a) => a.id === chatId) ?? null;

  return (
    <div className="anwendung">
      <Navigation
        aktiv={seite}
        waehle={setSeite}
        status={status}
        offenImPostfach={offenImPostfach}
        offeneLaeufe={offeneLaeufe}
        aufgaben={aufgaben}
        chatId={chatId}
        waehleChat={zeigeChat}
        neuerChat={() => void neuerChat()}
        loescheChat={(a) => void loescheChat(a)}
      />
      <main className="inhalt">
        {fehler && (
          <div className="fehlerleiste" onClick={() => setFehler(null)}>
            {fehler}
          </div>
        )}
        {seite === "chat" && (
          <ChatSeite
            aufgabe={offenerChat}
            chatId={chatId}
            neuerChat={() => void neuerChat()}
            chatGeaendert={chatGeaendert}
            zeigeLauf={zeigeLauf}
            zeigeChat={zeigeChat}
            auftraggeber={aufgaben.find((a) => a.id === offenerChat?.auftraggeberId) ?? null}
          />
        )}
        {seite === "workflows" && <WorkflowsSeite laufNr={laufNr} waehleLauf={setLaufNr} zeigeChat={zeigeChat} />}
        {seite === "agenten" && <AgentenSeite />}
        {seite === "instructions" && <InstructionsSeite />}
        {seite === "mcp" && <McpSeite />}
        {seite === "verbrauch" && <VerbrauchSeite />}
        {seite === "einrichtung" && <EinrichtungSeite />}
        {seite === "postfach" && <PostfachSeite zeigeChat={zeigeChat} zeigeLauf={zeigeLauf} />}
      </main>
    </div>
  );
}
