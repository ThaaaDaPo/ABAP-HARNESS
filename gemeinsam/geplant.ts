// Geplante Aufgaben (seit 2026-12-13): ein Prompt, den ein Agent nach Zeitplan ausführt – für kleine,
// wiederkehrende Arbeiten ohne Workflow. Jede Ausführung ist ein eigener Chat (Lauf), der nur auf der
// Seite „Geplante Aufgaben“ erscheint. Typen und der Hinweis, den der Agent mitbekommt.
import type { ModellWahl, VerbrauchSumme } from "./typen.ts";
import type { Zeitplan } from "./workflow/typen.ts";

/** Einmal zu einem Zeitpunkt in Ortszeit, z. B. "2026-12-14T08:00" (Wert eines datetime-local-Felds) */
export type EinmaligPlan = { art: "einmalig"; zeitpunkt: string };

/** Wie bei Workflows (zur Uhrzeit an Wochentagen, alle N Minuten), dazu einmalig */
export type GeplanterZeitplan = Zeitplan | EinmaligPlan;

/** Was David auf der Seite einstellt */
export interface GeplanteAufgabeDaten {
  name: string;
  /** Die Nachricht, die der Agent bei jeder Ausführung bekommt */
  prompt: string;
  agentId: string;
  /** Modell der Läufe – wie im Chat; beim Weiterschreiben im Lauf lässt es sich dort ändern */
  modellWahl: ModellWahl;
  /** Läufe arbeiten in diesem Projekt (Kontext und Projekt-Werkzeuge). Null = ohne Projekt */
  projektId: string | null;
  zeitplan: GeplanterZeitplan;
  /**
   * Tools, die der Agent in den Läufen dieser Aufgabe nicht bekommt, als "server/tool" – z. B. "outlook/mail_senden",
   * wenn ein Mail-Agent hier nur lesen soll. Sie gelten wie „verbieten“: nicht angeboten und abgelehnt. Leer = alle seine Tools.
   */
  gesperrteTools: string[];
  /** Pausiert startet nichts nach Zeitplan; „Jetzt ausführen“ geht trotzdem. Einmalige werden nach dem Lauf inaktiv. */
  aktiv: boolean;
}

/** Stand eines Laufs, aus Status und Verlauf seiner Aufgabe */
export type LaufStand = "laeuft" | "wartet" | "fertig" | "fehler" | "abgebrochen";

export interface GeplanteAufgabe extends GeplanteAufgabeDaten {
  id: string;
  erstelltAm: string;
  /** Nächster Start nach Zeitplan (ISO), null wenn keiner ansteht (pausiert, einmalig vorbei) */
  naechsteAusfuehrung: string | null;
  /** Was zuletzt nicht geklappt hat, z. B. „ausgelassen – der letzte Lauf wartet noch“. Leer = nichts */
  hinweis: string;
  letzterLauf: { gestartetAm: string; stand: LaufStand } | null;
  anzahlLaeufe: number;
  /** Beendete Läufe, deren Ausgabe David noch nicht angesehen hat (roter Punkt mit Zähler) */
  neueAusgaben: number;
}

export type GeplantAusloeser = "zeitplan" | "manuell";

/** Eine Ausführung, wie der Feed sie zeigt */
export interface GeplanterLauf {
  /** Die Aufgabe (der Chat) des Laufs */
  aufgabeId: string;
  gestartetAm: string;
  ausloeser: GeplantAusloeser;
  stand: LaufStand;
  /** Die letzte Antwort des Agenten. Null, solange er noch arbeitet oder wartet */
  ergebnis: string | null;
  /** Letzter Fehler bzw. Abbruch (zählt, wenn der Lauf damit endete) */
  meldung: string | null;
  /** David hat im Lauf weitergeschrieben – das Ergebnis ist dann die Antwort darauf */
  weitergeschrieben: boolean;
  /** Offene Freigaben und Rückfragen im Postfach */
  offenImPostfach: number;
  /** Beendet, aber noch nicht angesehen */
  neu: boolean;
  verbrauch: VerbrauchSumme;
}

/** Ein beendeter Lauf, wie das Postfach ihn unter „Fertig“ zeigt */
export interface FertigerLauf {
  aufgabeId: string;
  geplantId: string;
  /** Name der geplanten Aufgabe */
  name: string;
  agent: string | null;
  gestartetAm: string;
  stand: Extract<LaufStand, "fertig" | "fehler" | "abgebrochen">;
  ergebnis: string | null;
  meldung: string | null;
  /** Noch nicht angesehen */
  neu: boolean;
}

/**
 * Was die App mit dem Prompt eines Laufs mitschickt – steht im Lauf unter der Nachricht („mitgeschickt“,
 * E-114) und auf der Seite beim Bearbeiten.
 */
export function geplantHinweis(name: string): string {
  return (
    `Dies ist ein Lauf der geplanten Aufgabe „${name}“. Der Nutzer ist nicht dabei: Freigaben und Rückfragen landen in seinem ` +
    "Postfach, die Antwort kann dauern. Wird ein Vorschlag abgelehnt, wiederhole ihn nicht und suche keinen anderen Weg dafür. " +
    "Antworte zum Schluss mit dem vollständigen Ergebnis – es steht in der Übersicht der Aufgabe."
  );
}
