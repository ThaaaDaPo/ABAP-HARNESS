// Der Ablauf-Baum: was in einem Workflow-Lauf bzw. bei den Aufträgen eines Orchestrators im Chat
// passiert ist und gerade passiert – geordnet danach, welcher Agent was getan hat (V-36).
//
// Der Server baut ihn bei jeder Anfrage neu aus dem, was ohnehin gespeichert ist: Protokoll des Laufs,
// Verlauf jeder Aufgabe (Tool-Aufrufe, Nachrichten), Postfach und Verbrauch. Es gibt kein eigenes Log.

/** offen = noch nicht dran */
export type AblaufStatus = "offen" | "laeuft" | "wartet" | "fertig" | "fehler" | "abgebrochen";

export type AblaufArt =
  /** Baustein eines Workflows (Input, Agent, Orchestrator, Output) */
  | "baustein"
  /** Teilausführung eines Stapels */
  | "element"
  /** Auftrag eines Orchestrators an einen Agenten */
  | "auftrag"
  /** Tool-Aufruf eines Agenten */
  | "tool"
  /** Rückfrage eines Agenten an David */
  | "rueckfrage"
  /** Was der Agent schreibt – Begründung vor einem Auftrag oder seine Antwort */
  | "nachricht"
  /** Workflow, den ein Agent gestartet hat – mit eigenem Ablauf darunter */
  | "unterlauf";

/** Was der Knopf „Abbrechen“ an einem Knoten anhält. */
export type AblaufAbbruch =
  /** Zeile im Protokoll eines Laufs: Baustein, Element oder Auftrag */
  | { art: "schritt"; laufNr: number; schluessel: string }
  /** Ein beauftragter Agent im Chat */
  | { art: "aufgabe"; aufgabeId: string }
  /** Ein ganzer Lauf (Unter-Lauf) */
  | { art: "lauf"; laufNr: number };

/** Wie ein Tool-Aufruf durchs Gateway kam */
export type FreigabeStand = "offen" | "freigegeben" | "abgelehnt" | "aenderung";

export interface AblaufKnoten {
  /** Stabil über Neuladen hinweg (Aufklappen bleibt erhalten) */
  id: string;
  art: AblaufArt;
  titel: string;
  /** Wer hier arbeitet */
  agent?: string;
  /** Bei Bausteinen: input, agent, orchestrator, output */
  typ?: string;
  status: AblaufStatus;
  /** Auftrag, Element, Frage oder Nachricht */
  text?: string;
  /** Stand aus dem Protokoll, z. B. „3/5 erledigt“ oder der Fehler */
  meldung?: string;
  /** Ergebnis bzw. Antwort, gekürzt */
  ergebnis?: string;
  /** Nur Tools: die Argumente */
  argumente?: unknown;
  /** Nur Tools: Freigabe nötig gewesen – und wie entschieden */
  freigabe?: FreigabeStand;
  gestartetAm?: string;
  beendetAm?: string | null;
  /** Eigener Verbrauch in AI-Credits (ohne beauftragte Agenten) */
  credits?: number;
  /** Aufgabe mit dem vollständigen Verlauf */
  aufgabeId?: string;
  /** Zeile im Protokoll des Laufs – für die Details in der Lauf-Ansicht */
  schluessel?: string;
  /** Unter-Lauf: seine Nummer */
  laufNr?: number;
  abbrechen?: AblaufAbbruch;
  kinder: AblaufKnoten[];
}

/** Antwort von GET /api/aufgaben/:id/ablauf: die Aufträge des Chats, je Kennung aus auftrag_start */
export type ChatAblauf = Record<string, AblaufKnoten>;

/** Aktiv = man kann noch zusehen (und abbrechen) */
export const istAktiv = (status: AblaufStatus): boolean => status === "laeuft" || status === "wartet";

/** Alle Lauf-Nummern im Baum (der Lauf selbst und seine Unter-Läufe) – für die Live-Anzeige */
export function laufNummern(knoten: AblaufKnoten[], nummern = new Set<number>()): Set<number> {
  for (const k of knoten) {
    if (k.laufNr !== undefined) nummern.add(k.laufNr);
    laufNummern(k.kinder, nummern);
  }
  return nummern;
}

/** Steht irgendwo im Baum noch etwas aktiv da? */
export const irgendwoAktiv = (knoten: AblaufKnoten[]): boolean => knoten.some((k) => istAktiv(k.status) || irgendwoAktiv(k.kinder));
