// Linke Seitenleiste wie bei ChatGPT/Claude (E-113): oben „Neuer Chat“ und die Seiten der App mit
// Symbol, darunter alle Chats. Zähler für offene Postfach-Einträge und für Läufe, die auf David warten;
// unten der Schalter für Benachrichtigungen und die Modus-Anzeige. Die Chats samt Unter-Chats: ChatListe.
// „Sprechen“ ist keine eigene Seite mehr – das Mikrofon sitzt im Chat (E-112).
import { useState } from "react";
import type { Aufgabe, StatusAntwort } from "../../gemeinsam/typen.ts";
import { erlaubnis, frageErlaubnis } from "../live/benachrichtigung.ts";
import { ChatListe } from "./ChatListe.tsx";
import { Zeichen, type ZeichenName } from "./Zeichen.tsx";

export type SeitenName = "chat" | "workflows" | "postfach" | "agenten" | "instructions" | "mcp" | "verbrauch" | "einrichtung";

const eintraege: { name: Exclude<SeitenName, "chat">; titel: string; zeichen: ZeichenName }[] = [
  { name: "workflows", titel: "Workflows", zeichen: "workflow" },
  // Das Postfach ist für Workflows, die ohne David laufen (E-52, E-68). Freigaben aus Chats gibt er im Chat.
  { name: "postfach", titel: "Postfach", zeichen: "postfach" },
  { name: "agenten", titel: "Agenten", zeichen: "agent" },
  { name: "instructions", titel: "Instructions & Skills", zeichen: "buch" },
  { name: "mcp", titel: "MCP-Server", zeichen: "server" },
  { name: "verbrauch", titel: "Verbrauch", zeichen: "verbrauch" },
  { name: "einrichtung", titel: "Einrichtung", zeichen: "einstellungen" },
];

interface Eigenschaften {
  aktiv: SeitenName;
  waehle: (seite: SeitenName) => void;
  status: StatusAntwort | null;
  offenImPostfach: number;
  /** Workflow-Läufe, die warten oder unterbrochen sind */
  offeneLaeufe: number;
  aufgaben: Aufgabe[];
  chatId: string | null;
  waehleChat: (id: string) => void;
  neuerChat: () => void;
  loescheChat: (aufgabe: Aufgabe) => void;
}

export function Navigation(e: Eigenschaften) {
  const [benachrichtigung, setBenachrichtigung] = useState(erlaubnis);
  const zaehler = (name: SeitenName) => (name === "postfach" ? e.offenImPostfach : name === "workflows" ? e.offeneLaeufe : 0);

  return (
    <nav className="seitenleiste">
      <div className="marke">ABAP-HARNESS</div>

      <button className="nav-eintrag" onClick={e.neuerChat}>
        <Zeichen name="stift" />
        Neuer Chat
      </button>
      {eintraege.map((eintrag) => (
        <button key={eintrag.name} className={eintrag.name === e.aktiv ? "nav-eintrag aktiv" : "nav-eintrag"} onClick={() => e.waehle(eintrag.name)}>
          <Zeichen name={eintrag.zeichen} />
          {eintrag.titel}
          {zaehler(eintrag.name) > 0 && (
            <span className="zaehler" title={eintrag.name === "workflows" ? `${e.offeneLaeufe} Lauf/Läufe warten auf dich oder sind unterbrochen` : undefined}>
              {zaehler(eintrag.name)}
            </span>
          )}
        </button>
      ))}

      <div className="nav-abschnitt">Chats</div>
      <ChatListe aufgaben={e.aufgaben} chatId={e.chatId} chatSeiteOffen={e.aktiv === "chat"} waehleChat={e.waehleChat} loescheChat={e.loescheChat} />

      <div className="nav-fuss">
        {benachrichtigung === "aus" && (
          <button className="nav-hinweis" onClick={() => void frageErlaubnis().then(setBenachrichtigung)} title="Meldung, wenn ein Workflow auf dich wartet oder fertig ist">
            Benachrichtigungen einschalten
          </button>
        )}
        {benachrichtigung === "gesperrt" && (
          <span className="nav-hinweis" title="In den Website-Einstellungen des Browsers für localhost erlauben">
            Benachrichtigungen im Browser gesperrt
          </span>
        )}
        {e.status && (
          <div className="modus">
            <span className={e.status.modus === "copilot" ? "modus-punkt echt" : "modus-punkt"} />
            {e.status.modus === "copilot" ? "Copilot" : "Simulation"}
          </div>
        )}
      </div>
    </nav>
  );
}
