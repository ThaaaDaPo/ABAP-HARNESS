// Was ein Agent in einem Zeitabschnitt getan hat – gelesen aus dem Verlauf seiner Aufgabe: Tool-Aufrufe
// (mit Freigabe-Stand), Rückfragen und was er geschrieben hat. Daraus entstehen die Kinder jedes
// Agenten-Knotens im Ablauf-Baum, im Workflow wie im Chat.
//
// Warum ein Zeitabschnitt: Beauftragt ein Orchestrator denselben Agenten mehrmals, arbeitet der in
// derselben Sitzung (er kennt seine frühere Arbeit). Jeder Auftrag bekommt nur seinen Teil des Verlaufs.
import type { AblaufKnoten, AblaufStatus, FreigabeStand } from "../../gemeinsam/ablauf.ts";
import type { PostfachEintrag } from "../../gemeinsam/typen.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { holeEintraegeDerAufgabe } from "../datenbank/postfach.ts";
import { credits, summeDerAufgabeZwischen } from "../datenbank/verbrauch.ts";

/**
 * Diese Tools zeigt der Baum auf eigene Art: Aufträge und gestartete Workflows als eigene Knoten,
 * Rückfragen als Frage, das gemeldete Ergebnis am Knoten. Ihr Aufruf erscheint nur, wenn er scheitert.
 */
const eigeneDarstellung = new Set(["agent_beauftragen", "workflow_starten", "ergebnis_melden", "rueckfrage_stellen"]);

/** Ein Knoten mit seinem Zeitpunkt – zum Einsortieren zwischen Aufträge und Unter-Läufe */
export interface Eintrag {
  zeit: string;
  knoten: AblaufKnoten;
}

export interface Abschnitt {
  aufgabeId: string;
  von: string;
  /** Null: bis jetzt */
  bis: string | null;
  /** Arbeitet der Agent hier noch? Sonst gilt ein Tool ohne Ende als abgebrochen. */
  aktiv: boolean;
}

export const kuerze = (text: string, laenge: number): string => (text.length > laenge ? `${text.slice(0, laenge - 1)}…` : text);

export const imAbschnitt = (zeit: string, abschnitt: { von: string; bis: string | null }): boolean =>
  zeit >= abschnitt.von && (abschnitt.bis === null || zeit <= abschnitt.bis);

/** Nach Zeit sortiert, bei Gleichstand in der Reihenfolge des Einfügens */
export const sortiert = (eintraege: Eintrag[]): AblaufKnoten[] => [...eintraege].sort((a, b) => (a.zeit < b.zeit ? -1 : a.zeit > b.zeit ? 1 : 0)).map((e) => e.knoten);

/** Eigener Verbrauch der Aufgabe im Abschnitt, in AI-Credits */
export const creditsIm = (db: Datenbank, abschnitt: Omit<Abschnitt, "aktiv">): number =>
  credits(summeDerAufgabeZwischen(db, abschnitt.aufgabeId, abschnitt.von, abschnitt.bis));

function freigabeStand(eintrag: PostfachEintrag): FreigabeStand | undefined {
  switch (eintrag.status) {
    case "offen":
      return "offen";
    case "freigegeben":
    case "fehlgeschlagen":
      return "freigegeben";
    case "verworfen":
      return "abgelehnt";
    case "aenderung_angefordert":
      return "aenderung";
    default:
      return undefined;
  }
}

function rueckfrage(eintrag: PostfachEintrag, zeit: string): AblaufKnoten {
  const offen = eintrag.status === "offen";
  const status: AblaufStatus = offen ? "wartet" : eintrag.status === "verworfen" ? "abgebrochen" : "fertig";
  return {
    id: `p:${eintrag.nr}`,
    art: "rueckfrage",
    titel: "Rückfrage",
    status,
    text: String((eintrag.argumente as { frage?: string } | null)?.frage ?? ""),
    ...(eintrag.antwort ? { ergebnis: eintrag.antwort } : {}),
    gestartetAm: zeit,
    kinder: [],
  };
}

const nachricht = (id: string, text: string, status: AblaufStatus): AblaufKnoten => ({ id, art: "nachricht", titel: "", text: kuerze(text, 1200), status, kinder: [] });

/** Die Tool-Aufrufe, Rückfragen und Nachrichten des Agenten im Abschnitt, mit Zeitpunkt. */
export function aktivitaet(db: Datenbank, abschnitt: Abschnitt): Eintrag[] {
  const ereignisse = holeEreignisse(db, abschnitt.aufgabeId).filter((e) => imAbschnitt(e.zeitpunkt, abschnitt));
  const eintraege = new Map(holeEintraegeDerAufgabe(db, abschnitt.aufgabeId).map((e) => [e.nr, e]));
  const tools = new Map<string, AblaufKnoten>();
  const liste: Eintrag[] = [];

  // Kommt der Vorschlag vor dem Tool-Start (Copilot), entsteht der Knoten schon dort
  const tool = (aufrufId: string, zeit: string): AblaufKnoten => {
    let knoten = tools.get(aufrufId);
    if (!knoten) {
      knoten = { id: `t:${aufrufId}`, art: "tool", titel: "", status: abschnitt.aktiv ? "laeuft" : "abgebrochen", gestartetAm: zeit, kinder: [] };
      tools.set(aufrufId, knoten);
      liste.push({ zeit, knoten });
    }
    return knoten;
  };

  for (const e of ereignisse) {
    switch (e.art) {
      case "tool_start": {
        const knoten = tool(e.aufrufId, e.zeitpunkt);
        knoten.titel = e.toolName;
        knoten.argumente = e.argumente;
        break;
      }
      case "tool_ende": {
        const knoten = tools.get(e.aufrufId);
        if (!knoten) break;
        knoten.status = e.erfolgreich ? "fertig" : "fehler";
        knoten.ergebnis = kuerze(e.ergebnis, 1500);
        knoten.beendetAm = e.zeitpunkt;
        break;
      }
      case "postfach": {
        const eintrag = eintraege.get(e.postfachNr);
        if (!eintrag || e.eintragsArt === "meldung") break;
        if (e.eintragsArt === "rueckfrage") {
          liste.push({ zeit: e.zeitpunkt, knoten: rueckfrage(eintrag, e.zeitpunkt) });
          break;
        }
        if (!e.aufrufId) break;
        const knoten = tool(e.aufrufId, e.zeitpunkt);
        if (!knoten.titel) knoten.titel = e.toolName;
        knoten.freigabe = freigabeStand(eintrag);
        break;
      }
      case "agent_nachricht":
        if (e.text.trim()) liste.push({ zeit: e.zeitpunkt, knoten: nachricht(`n:${e.nr}`, e.text.trim(), "fertig") });
        break;
      case "abbruch":
        liste.push({ zeit: e.zeitpunkt, knoten: nachricht(`n:${e.nr}`, e.text, "abgebrochen") });
        break;
      case "fehler":
        liste.push({ zeit: e.zeitpunkt, knoten: nachricht(`n:${e.nr}`, e.meldung, "fehler") });
        break;
    }
  }

  for (const knoten of tools.values()) {
    if (knoten.freigabe === "offen" && !knoten.beendetAm) knoten.status = abschnitt.aktiv ? "wartet" : "abgebrochen";
    if (knoten.freigabe === "abgelehnt" || knoten.freigabe === "aenderung") knoten.status = "abgebrochen";
  }
  return liste.filter(({ knoten }) => {
    if (knoten.art !== "tool" || !eigeneDarstellung.has(knoten.titel)) return true;
    if (knoten.titel === "rueckfrage_stellen") return false;
    // z. B. „Nicht beauftragt: Das Limit … ist erreicht“; „Nicht ausgeführt“ nach einem Abbruch zeigt der Auftrag selbst
    return knoten.status === "fehler" || /^(Fehler|Nicht beauftragt)/.test(knoten.ergebnis ?? "");
  });
}
