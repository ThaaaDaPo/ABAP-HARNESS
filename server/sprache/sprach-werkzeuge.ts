// Werkzeuge des Sprachassistenten im Chat (E-112). Er ist nur die Stimme: Arbeit gibt er an den Agenten
// des Chats weiter (der kann ein Orchestrator sein und selbst andere beauftragen), den Stand fragt er ab,
// und über Freigaben und Rückfragen entscheidet er nur auf Davids ausdrückliches Wort.
// Alles geht über dieselben Wege wie die Knöpfe im Chat – es gibt keine Abkürzung am Postfach vorbei.
import { stelleDar } from "../../gemeinsam/argumente-darstellung.ts";
import type { SprachEreignis } from "../../gemeinsam/typen.ts";
import type { ChatDienst } from "../chat/chat-dienst.ts";
import { holeAgent } from "../datenbank/agenten.ts";
import * as aufgaben from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { holeEintraegeDerAufgabe, offeneStatus } from "../datenbank/postfach.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";
import type { PostfachDienst } from "../postfach/postfach-dienst.ts";

export interface SprachWerkzeugKontext {
  db: Datenbank;
  chat: ChatDienst;
  postfach: PostfachDienst;
  /** Der Chat, zu dem das Gespräch gehört */
  aufgabeId: string;
  melde: (ereignis: SprachEreignis) => void;
  /** Nummer der laufenden Runde des Gesprächs */
  runde: () => number;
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
  const agent = holeAgent(db, aufgabe.agentId);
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
        k.melde({ art: "uebergeben", runde: k.runde(), auftrag });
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
      name: "agent_anhalten",
      beschreibung: "Hält den Agenten des Chats an (bricht seine laufende Arbeit ab). Nur auf ausdrücklichen Wunsch des Nutzers.",
      parameter: { type: "object", properties: {} },
      async fuehreAus() {
        await k.chat.brecheAb(k.aufgabeId);
        return "Angehalten.";
      },
    },
  ];
}
