// Werkzeuge des Sprachassistenten im Chat (E-112). Er ist nur die Stimme: Arbeit gibt er an den Agenten
// des Chats weiter (der kann ein Orchestrator sein und selbst andere beauftragen), den Stand fragt er ab,
// und über Freigaben und Rückfragen entscheidet er nur auf Davids ausdrückliches Wort.
// Den Agenten des Chats kann er wechseln (wie die Auswahl im Chat), damit es weitergeht, wenn der falsche dran ist.
// Darf er beauftragen (Agenten-Seite, E-118), gibt er angehakten Agenten – z. B. einem Orchestrator – direkt
// Aufträge (agent_beauftragen). Er wartet nicht darauf; das Ergebnis meldet ihm die App.
// Alles geht über dieselben Wege wie die Knöpfe im Chat – es gibt keine Abkürzung am Postfach vorbei.
// Sichtbar ist alles: Jeder Aufruf steht im Sprach-Panel, die Werkzeuge selbst auf der Agenten-Seite.
import { stelleDar } from "../../gemeinsam/argumente-darstellung.ts";
import { nurDirekt } from "../../gemeinsam/einrichter.ts";
import type { SprachWerkzeugInfo } from "../../gemeinsam/typen.ts";
import { auftragsWerkzeug, beauftragbareAgenten } from "../beauftragung/beauftragung.ts";
import type { AuftragsAusgang, ChatAuftraege } from "../beauftragung/chat-auftraege.ts";
import type { ChatDienst } from "../chat/chat-dienst.ts";
import { holeAgent, holeAlleAgenten } from "../agenten/agenten-ordner.ts";
import * as aufgaben from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { holeEintraegeDerAufgabe, offeneStatus } from "../datenbank/postfach.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";
import type { PostfachDienst } from "../postfach/postfach-dienst.ts";
import { sprachAgentId } from "./sprach-agent.ts";

export interface SprachWerkzeugKontext {
  db: Datenbank;
  chat: ChatDienst;
  postfach: PostfachDienst;
  /** Der Chat, zu dem das Gespräch gehört */
  aufgabeId: string;
}

const statusText: Record<string, string> = {
  bereit: "ist fertig und wartet auf eine neue Aufgabe",
  eingereiht: "ist eingereiht und fängt gleich an",
  arbeitet: "arbeitet gerade",
  wartet: "wartet auf eine Entscheidung des Nutzers",
  erledigt: "hat die Aufgabe erledigt",
  abgebrochen: "wurde abgebrochen",
};

function kuerze(text: string, laenge: number): string {
  const einzeilig = text.replace(/\s+/g, " ").trim();
  return einzeilig.length > laenge ? `${einzeilig.slice(0, laenge)} …` : einzeilig;
}

/** Offene Freigaben und Rückfragen des Chats – vorlesbar, mit Nummer zum Entscheiden. */
export function offeneEintraegeText(db: Datenbank, aufgabeId: string): string[] {
  return holeEintraegeDerAufgabe(db, aufgabeId)
    .filter((e) => offeneStatus.includes(e.status) && e.art !== "meldung")
    .map((e) => {
      if (e.art === "rueckfrage") return `Rückfrage #${e.nr}: ${kuerze(String((e.argumente as { frage?: string })?.frage ?? ""), 600)}`;
      const { kurzfassung } = stelleDar(e.argumente);
      return `Freigabe #${e.nr}: Tool ${e.server}-${e.tool}${kurzfassung ? ` (${kurzfassung})` : ""}`;
    });
}

/** Die letzte Antwort des Agenten im Chat, gekürzt */
export function letzteAntwort(db: Datenbank, aufgabeId: string, laenge = 2500): string | null {
  const letzte = holeEreignisse(db, aufgabeId).findLast((e) => e.art === "agent_nachricht");
  return letzte?.art === "agent_nachricht" ? kuerze(letzte.text, laenge) : null;
}

/** Stand des Chats als kurzer Text für den Sprachassistenten */
export function standText(db: Datenbank, aufgabeId: string): string {
  const aufgabe = aufgaben.holeAufgabe(db, aufgabeId);
  if (!aufgabe) return "Den Chat gibt es nicht mehr.";
  const agent = holeAgent(aufgabe.agentId);
  const zeilen = [`Chat „${aufgabe.titel}“. Der Agent ${agent?.name ?? aufgabe.agentId} ${statusText[aufgabe.status] ?? aufgabe.status}.`];
  const offen = offeneEintraegeText(db, aufgabeId);
  if (offen.length > 0) zeilen.push("Offen:", ...offen.map((o) => `- ${o}`));
  const ereignisse = holeEreignisse(db, aufgabeId);
  const letzteNachricht = ereignisse.findLast((e) => e.art === "nutzer_nachricht");
  if (letzteNachricht?.art === "nutzer_nachricht") zeilen.push(`Letzte Aufgabe an den Agenten: ${kuerze(letzteNachricht.text, 400)}`);
  const antwort = letzteAntwort(db, aufgabeId);
  if (antwort) zeilen.push(`Letzte Antwort des Agenten: ${antwort}`);
  return zeilen.join("\n");
}

/** Die Agenten, die einen Chat bearbeiten können – außer dem Sprachassistenten selbst und dem Einrichter (nur für David, E-174) */
function chatAgenten() {
  return holeAlleAgenten().filter((a) => a.id !== sprachAgentId && !nurDirekt(a.id));
}

/** Im Chat des Einrichters entscheidet nur David selbst – nicht der Sprachassistent für ihn (E-174) */
function istEinrichterChat(db: Datenbank, aufgabeId: string): boolean {
  return nurDirekt(aufgaben.holeAufgabe(db, aufgabeId)?.agentId ?? "");
}

/** Erster Satz des Auftrags als kurze Beschreibung */
function kurzbeschreibung(auftrag: string): string {
  return kuerze(auftrag.split(/(?<=[.!?])\s|\n/)[0] ?? "", 160);
}

/** Agent nach Name (Groß-/Kleinschreibung egal) oder Kennung; bei Mehrdeutigkeit null */
function findeAgent(angabe: string) {
  const gesucht = angabe.trim().toLowerCase();
  const alle = chatAgenten();
  const genau = alle.filter((a) => a.id === angabe.trim() || a.name.toLowerCase() === gesucht);
  if (genau.length === 1) return genau[0];
  const teilweise = alle.filter((a) => a.name.toLowerCase().includes(gesucht));
  return teilweise.length === 1 ? teilweise[0] : null;
}

export function erstelleSprachWerkzeuge(k: SprachWerkzeugKontext): PlattformTool[] {
  return [
    {
      name: "an_agent_geben",
      beschreibung:
        "Gibt dem Agenten des Chats eine Aufgabe – für alles, was Arbeit ist (ABAP, SAP, Jira, Dateien, Workflows, Recherche). " +
        "Formuliere den Auftrag vollständig und eigenständig, mit allen Angaben des Nutzers. Er erscheint im Chat als Nachricht. " +
        "Kehrt sofort zurück; wenn der Agent fertig ist oder etwas braucht, bekommst du eine Meldung der App.",
      parameter: {
        type: "object",
        properties: { auftrag: { type: "string", description: "Der Auftrag an den Agenten, als vollständige Nachricht" } },
        required: ["auftrag"],
      },
      fuehreAus(argumente) {
        const auftrag = String(argumente?.auftrag ?? "").trim();
        if (!auftrag) return "Fehler: Der Auftrag ist leer.";
        try {
          k.chat.nimmNachrichtAn(k.aufgabeId, auftrag, [], "sprache");
        } catch (fehler) {
          return `Nicht übergeben: ${(fehler as Error).message}`;
        }
        return "Übergeben. Der Agent arbeitet daran; du bekommst eine Meldung, wenn er fertig ist oder etwas braucht.";
      },
    },
    {
      name: "stand_abfragen",
      beschreibung: "Liefert den Stand des Chats: was der Agent gerade tut, offene Freigaben und Rückfragen (mit Nummer) und seine letzte Antwort.",
      parameter: { type: "object", properties: {} },
      fuehreAus: () => standText(k.db, k.aufgabeId),
    },
    {
      name: "entscheiden",
      beschreibung:
        "Entscheidet über eine offene Freigabe oder Rückfrage (Nummer aus stand_abfragen oder der Meldung). " +
        "NUR wenn der Nutzer es ausdrücklich gesagt hat – im Zweifel erst nachfragen. " +
        "freigeben: Aufruf ausführen. verwerfen: nicht ausführen (bricht ab). antworten: Antwort auf eine Rückfrage bzw. Änderungswunsch zu einer Freigabe.",
      parameter: {
        type: "object",
        properties: {
          nr: { type: "number", description: "Nummer der Freigabe bzw. Rückfrage" },
          entscheidung: { type: "string", enum: ["freigeben", "verwerfen", "antworten"] },
          text: { type: "string", description: "Nur bei antworten: die Antwort bzw. der Änderungswunsch" },
        },
        required: ["nr", "entscheidung"],
      },
      async fuehreAus(argumente) {
        const nr = Number(argumente?.nr);
        if (istEinrichterChat(k.db, k.aufgabeId)) return "Nicht erledigt: Beim Einrichter entscheidet der Nutzer selbst im Chat.";
        const eintrag = holeEintraegeDerAufgabe(k.db, k.aufgabeId).find((e) => e.nr === nr);
        if (!eintrag) return `Fehler: In diesem Chat gibt es keinen Eintrag #${nr}.`;
        try {
          switch (argumente?.entscheidung) {
            case "freigeben":
              await k.postfach.freigeben(nr);
              return `#${nr} freigegeben – der Agent macht weiter.`;
            case "verwerfen":
              k.postfach.verwerfen(nr);
              return `#${nr} verworfen.`;
            case "antworten": {
              const text = String(argumente?.text ?? "").trim();
              if (!text) return "Fehler: Für antworten fehlt der Text.";
              k.postfach.antworten(nr, text);
              return `Antwort zu #${nr} übergeben.`;
            }
            default:
              return "Fehler: entscheidung muss freigeben, verwerfen oder antworten sein.";
          }
        } catch (fehler) {
          return `Nicht erledigt: ${(fehler as Error).message}`;
        }
      },
    },
    {
      name: "agenten_auflisten",
      beschreibung: "Liefert die Agenten, die diesen Chat bearbeiten können, mit kurzer Beschreibung, und welcher gerade zuständig ist.",
      parameter: { type: "object", properties: {} },
      fuehreAus() {
        const aktuell = aufgaben.holeAufgabe(k.db, k.aufgabeId)?.agentId;
        return chatAgenten()
          .map((a) => `- ${a.name}${a.id === aktuell ? " (zuständig)" : ""}: ${kurzbeschreibung(a.auftrag) || "ohne Beschreibung"}`)
          .join("\n");
      },
    },
    {
      name: "agent_wechseln",
      beschreibung:
        "Wechselt den Agenten dieses Chats – wie die Agenten-Auswahl im Chat. Der Verlauf bleibt, der neue Agent übernimmt ab der nächsten Aufgabe. " +
        "Nutze es, wenn der Nutzer es sagt oder der zuständige Agent für die Arbeit offensichtlich nicht passt (dann vorher kurz nachfragen). " +
        "Namen liefert agenten_auflisten.",
      parameter: {
        type: "object",
        properties: { agent: { type: "string", description: "Name des Agenten (wie in agenten_auflisten)" } },
        required: ["agent"],
      },
      fuehreAus(argumente) {
        const angabe = String(argumente?.agent ?? "");
        const agent = findeAgent(angabe);
        if (!agent) return `Fehler: Keinen eindeutigen Agenten „${angabe}“ gefunden. Zur Wahl: ${chatAgenten().map((a) => a.name).join(", ")}.`;
        if (aufgaben.holeAufgabe(k.db, k.aufgabeId)?.agentId === agent.id) return `${agent.name} ist schon zuständig.`;
        try {
          k.chat.setzeAgent(k.aufgabeId, agent.id);
        } catch (fehler) {
          return `Nicht gewechselt: ${(fehler as Error).message}`;
        }
        const beschaeftigt = k.chat.istBeschaeftigt(k.aufgabeId);
        return `Gewechselt: ${agent.name} ist jetzt zuständig${beschaeftigt ? " – ab der nächsten Aufgabe; die laufende macht der bisherige Agent fertig" : ""}. Neue Arbeit gibst du wie bisher mit an_agent_geben weiter.`;
      },
    },
    {
      name: "agent_anhalten",
      beschreibung: "Hält den Agenten des Chats an (bricht seine laufende Arbeit ab), dazu Aufträge, die du mit agent_beauftragen erteilt hast. Nur auf ausdrücklichen Wunsch des Nutzers.",
      parameter: { type: "object", properties: {} },
      async fuehreAus() {
        await k.chat.brecheAb(k.aufgabeId);
        return "Angehalten.";
      },
    },
  ];
}

export interface SprachAuftragsKontext {
  db: Datenbank;
  auftraege: ChatAuftraege;
  aufgabeId: string;
  /** Nummer der laufenden Runde – die Höchstzahl gilt je Äußerung */
  runde: () => number;
  /** Der Auftrag ist zu Ende: Die App meldet es dem Sprachassistenten */
  ergebnis: (agentName: string, nr: number, ausgang: AuftragsAusgang) => void;
}

const sprachAuftragsText =
  "Gibt einem bestimmten Agenten einen eigenen Auftrag – zusätzlich zum Agenten des Chats, z. B. einem Orchestrator, der weitere Agenten beauftragt. " +
  "Formuliere den Auftrag vollständig, mit allen Angaben des Nutzers – der Agent kennt nur diesen Auftrag. Der Auftrag erscheint im Chat. " +
  "Kehrt sofort zurück; wenn der Agent fertig ist, bekommst du eine Meldung der App mit seinem Ergebnis. Freigaben darin erscheinen im Chat und werden dir gemeldet.";

/**
 * agent_beauftragen für den Sprachassistenten (E-118) – nur, wenn er Agenten beauftragen darf. Wie beim
 * Orchestrator, aber ohne Warten: Der Auftrag läuft im Chat, das Ergebnis kommt als Meldung der App.
 */
export function sprachAuftragsWerkzeug(k: SprachAuftragsKontext): PlattformTool | null {
  const sprache = holeAgent(sprachAgentId);
  const agenten = sprache ? beauftragbareAgenten(sprache) : [];
  if (!sprache || agenten.length === 0) return null;
  let zaehler = { runde: -1, anzahl: 0 };
  return auftragsWerkzeug({
    agenten,
    max: sprache.maxAuftraege,
    beschreibung: sprachAuftragsText,
    bisher: () => (zaehler.runde === k.runde() ? zaehler.anzahl : 0),
    async erledige(agent, auftrag, nr) {
      const laeuft = k.auftraege.beauftrageAusGespraech(k.aufgabeId, agent, auftrag, nr);
      zaehler = { runde: k.runde(), anzahl: nr };
      void laeuft.then((ausgang) => k.ergebnis(agent.name, nr, ausgang));
      return `Auftrag #${nr} an ${agent.name} erteilt. Er arbeitet daran; du bekommst eine Meldung, wenn er fertig ist oder etwas braucht.`;
    },
  });
}

/** Name, Beschreibung und Argumente der Werkzeuge – für die Agenten-Seite. Ausgeführt wird dabei nichts. */
export function sprachWerkzeugInfos(): SprachWerkzeugInfo[] {
  const feste = erstelleSprachWerkzeuge({} as SprachWerkzeugKontext).map(({ name, beschreibung, parameter }) => ({ name, beschreibung, parameter }));
  const beauftragen = auftragsWerkzeug({ agenten: [], max: 0, beschreibung: sprachAuftragsText, bisher: () => 0, erledige: async () => "" });
  return [
    ...feste,
    {
      name: beauftragen.name,
      beschreibung: `Nur, wenn unter „Darf beauftragen“ Agenten angehakt sind – dahinter steht dann ihre Liste. ${sprachAuftragsText}`,
      parameter: beauftragen.parameter,
    },
  ];
}
