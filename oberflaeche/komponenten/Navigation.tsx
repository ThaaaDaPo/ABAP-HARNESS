// Linke Seitenleiste wie bei ChatGPT/Claude (E-113): oben „Neuer Chat“ und die Seiten der App mit
// Symbol, darunter alle Chats. Zähler für offene Postfach-Einträge und für Läufe, die auf David warten;
// unten der Schalter für Benachrichtigungen und die Modus-Anzeige. Die Chats samt Unter-Chats: ChatListe.
// „Sprechen“ ist keine eigene Seite mehr – das Mikrofon sitzt im Chat (E-112).
//
// Projekte (seit 2026-12-10): Über der Liste schaltet „Chats | Projekte“ um. Bei Projekten heißt der Knopf
// oben „Neues Projekt“, und die Liste zeigt die Projekte mit ihren Chats darunter. Chats eines Projekts
// stehen nur dort, nicht bei den Chats.
import { useState } from "react";
import type { Projekt } from "../../gemeinsam/projekt.ts";
import type { Aufgabe, StatusAntwort } from "../../gemeinsam/typen.ts";
import { erlaubnis, frageErlaubnis } from "../live/benachrichtigung.ts";
import { ChatListe } from "./ChatListe.tsx";
import { ProjektListe } from "./ProjektListe.tsx";
import { Zeichen, type ZeichenName } from "./Zeichen.tsx";

export type SeitenName = "chat" | "projekt" | "workflows" | "geplant" | "postfach" | "agenten" | "instructions" | "mcp" | "verbrauch";

/** Was die Liste in der Seitenleiste zeigt */
export type ListenBereich = "chats" | "projekte";

const eintraege: { name: Exclude<SeitenName, "chat" | "projekt">; titel: string; zeichen: ZeichenName }[] = [
  { name: "workflows", titel: "Workflows", zeichen: "workflow" },
  // Ein Prompt nach Zeitplan; ihre Läufe stehen nur dort, nicht bei den Chats
  { name: "geplant", titel: "Geplante Aufgaben", zeichen: "uhr" },
  // Das Postfach ist für Workflows, die ohne David laufen (E-52, E-68). Freigaben aus Chats gibt er im Chat.
  { name: "postfach", titel: "Postfach", zeichen: "postfach" },
  { name: "agenten", titel: "Agenten", zeichen: "agent" },
  { name: "instructions", titel: "Instructions & Skills", zeichen: "buch" },
  { name: "mcp", titel: "MCP-Server", zeichen: "server" },
  { name: "verbrauch", titel: "Verbrauch", zeichen: "verbrauch" },
];

interface Eigenschaften {
  aktiv: SeitenName;
  waehle: (seite: SeitenName) => void;
  status: StatusAntwort | null;
  offenImPostfach: number;
  /** Workflow-Läufe, die warten oder unterbrochen sind */
  offeneLaeufe: number;
  /** Beendete Läufe geplanter Aufgaben, die David noch nicht angesehen hat */
  neueGeplante: number;
  aufgaben: Aufgabe[];
  chatId: string | null;
  waehleChat: (id: string) => void;
  neuerChat: () => void;
  loescheChat: (aufgabe: Aufgabe) => void;
  bereich: ListenBereich;
  waehleBereich: (bereich: ListenBereich) => void;
  projekte: Projekt[];
  projektId: string | null;
  waehleProjekt: (id: string) => void;
  neuesProjekt: () => void;
  neuerChatImProjekt: (projektId: string) => void;
}

export function Navigation(e: Eigenschaften) {
  const [benachrichtigung, setBenachrichtigung] = useState(erlaubnis);
  const zaehler = (name: SeitenName) =>
    name === "postfach" ? e.offenImPostfach : name === "workflows" ? e.offeneLaeufe : name === "geplant" ? e.neueGeplante : 0;
  const zaehlerTitel: Partial<Record<SeitenName, string>> = {
    workflows: `${e.offeneLaeufe} Lauf/Läufe warten auf dich oder sind unterbrochen`,
    geplant: `${e.neueGeplante} neue Ausgabe(n) geplanter Aufgaben, noch nicht angesehen`,
  };

  return (
    <nav className="seitenleiste">
      <div className="app-marke" aria-label="C.A.S.E">
        <span className="app-name">
          C<i>.</i>A<i>.</i>S<i>.</i>E
        </span>
      </div>

      {e.bereich === "chats" ? (
        <button className="nav-eintrag" onClick={e.neuerChat}>
          <Zeichen name="stift" />
          Neuer Chat
        </button>
      ) : (
        <button className={e.aktiv === "projekt" && !e.projektId ? "nav-eintrag aktiv" : "nav-eintrag"} onClick={e.neuesProjekt}>
          <Zeichen name="plus" />
          Neues Projekt
        </button>
      )}
      {eintraege.map((eintrag) => (
        <button key={eintrag.name} className={eintrag.name === e.aktiv ? "nav-eintrag aktiv" : "nav-eintrag"} onClick={() => e.waehle(eintrag.name)}>
          <Zeichen name={eintrag.zeichen} />
          {eintrag.titel}
          {zaehler(eintrag.name) > 0 && (
            <span className={eintrag.name === "geplant" ? "zaehler neu" : "zaehler"} title={zaehlerTitel[eintrag.name]}>
              {zaehler(eintrag.name)}
            </span>
          )}
        </button>
      ))}

      <div className="nav-umschalter" role="tablist">
        {(["chats", "projekte"] as const).map((b) => (
          <button key={b} role="tab" aria-selected={e.bereich === b} className={e.bereich === b ? "aktiv" : ""} onClick={() => e.waehleBereich(b)}>
            {b === "chats" ? "Chats" : "Projekte"}
          </button>
        ))}
      </div>
      {e.bereich === "chats" ? (
        <ChatListe
          aufgaben={e.aufgaben.filter((a) => !a.projektId)}
          chatId={e.chatId}
          chatSeiteOffen={e.aktiv === "chat"}
          waehleChat={e.waehleChat}
          loescheChat={e.loescheChat}
        />
      ) : (
        <ProjektListe
          projekte={e.projekte}
          aufgaben={e.aufgaben.filter((a) => a.projektId)}
          projektId={e.projektId}
          projektSeiteOffen={e.aktiv === "projekt"}
          chatId={e.chatId}
          chatSeiteOffen={e.aktiv === "chat"}
          waehleProjekt={e.waehleProjekt}
          waehleChat={e.waehleChat}
          neuerChat={e.neuerChatImProjekt}
          loescheChat={e.loescheChat}
        />
      )}

      <div className="nav-fuss">
        {benachrichtigung === "aus" && (
          <button className="nav-hinweis" onClick={() => void frageErlaubnis().then(setBenachrichtigung)} title="Meldung, wenn ein Workflow oder eine geplante Aufgabe auf dich wartet oder fertig ist">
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
