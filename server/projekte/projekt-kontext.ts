// Was ein Agent im Projekt zusätzlich in den Systemprompt bekommt: wer das Projekt ist, die
// Projekt-Instructions, die Regeln für das Gedächtnis und PROJEKT.md vollständig.
//
// Bewusst nur PROJEKT.md ganz – das ist das Inhaltsverzeichnis mit dem Stand. Alles andere liest der Agent
// bei Bedarf mit projekt_lesen bzw. projekt_suchen. So bleibt jede neue Sitzung klein (spart Credits) und
// ein neuer Chat weiß trotzdem, worum es geht – das Vorgehen von Claude Code mit CLAUDE.md.
//
// Der Text steht im Chat unter der ersten Nachricht einer Sitzung (E-114) und auf der Projektseite.
import { hauptDatei, type Projekt } from "../../gemeinsam/projekt.ts";

/** Ab dieser Länge mahnt die Projektseite, PROJEKT.md zu kürzen */
export const hauptDateiRichtwert = 8_000;

export interface KontextAngaben {
  projekt: Projekt;
  /** Inhalt von PROJEKT.md */
  hauptDatei: string;
  /** Die Projekt-Werkzeuge, die dieser Agent hat */
  werkzeuge: string[];
}

function regeln(werkzeuge: string[]): string[] {
  const lesen = werkzeuge.includes("projekt_lesen");
  const suchen = werkzeuge.includes("projekt_suchen");
  const schreiben = werkzeuge.includes("projekt_schreiben") || werkzeuge.includes("projekt_ersetzen");

  const zeilen: string[] = [];
  if (lesen || suchen) {
    zeilen.push(
      `- Bevor du den Nutzer etwas fragst, das im Projekt stehen könnte, sieh nach (${[lesen && "projekt_lesen", suchen && "projekt_suchen"].filter(Boolean).join(", ")}). Lies Dateien erst, wenn du sie brauchst – nicht alle auf Vorrat.`,
    );
  } else {
    zeilen.push("- Du hast kein Werkzeug, um weitere Dateien des Projekts zu lesen; du kennst nur PROJEKT.md unten.");
  }
  if (schreiben) {
    zeilen.push(
      "- Das Gedächtnis pflegst du selbst, ohne zu fragen. Der Chat ist kein Gedächtnis: Was ein späterer Chat wissen muss, gehört ins Projekt.",
      "- Trifft der Nutzer eine Entscheidung, trage sie sofort in entscheidungen.md ein (Datum, Entscheidung, Begründung bzw. Quelle).",
      "- Offenes kommt nach offene-fragen.md. Ist eine Frage beantwortet, verschiebe sie als Entscheidung nach entscheidungen.md.",
      "- SAP-Objekte des Projekts stehen in sap-objekte.md (Objekt, Art, Paket, Rolle). Behält der Nutzer eine Änderung (Keep), trägt die App das Objekt selbst ein – ergänze dort nur die Rolle. Objekte, die zum Projekt gehören, ohne dass du sie änderst, trägst du selbst ein.",
      "- Erkenntnisse und Details (Tabellen, Abläufe, Fallstricke) gehören nach notizen/<thema>.md.",
      `- ${hauptDatei} enthält Ziel, aktuellen Stand, nächste Schritte und das Verzeichnis der Dateien. Halte sie kurz (höchstens etwa 80 Zeilen) – Details in die anderen Dateien. Ist ein Arbeitsschritt fertig, aktualisiere „Aktueller Stand“ und „Nächste Schritte“.`,
      "- Kleine Änderungen mit projekt_ersetzen, nicht die ganze Datei neu schreiben. Schreib knapp: nur was später gebraucht wird.",
    );
  } else {
    zeilen.push("- Du kannst das Gedächtnis nicht ändern. Was festgehalten werden sollte, nenne in deiner Antwort.");
  }
  return zeilen;
}

export function projektKontext({ projekt, hauptDatei: inhalt, werkzeuge }: KontextAngaben): string {
  const teile = [
    `# Projekt „${projekt.name}“`,
    "",
    "Du arbeitest in einem Projekt. Es hat ein Gedächtnis aus Markdown-Dateien, das für alle Chats des Projekts gilt.",
    projekt.beschreibung ? `\nBeschreibung: ${projekt.beschreibung}` : "",
  ];
  if (projekt.instructions.trim()) {
    teile.push("", "## Projekt-Instructions (gelten für alle Agenten im Projekt)", "", projekt.instructions.trim());
  }
  teile.push("", "## Umgang mit dem Gedächtnis", "", ...regeln(werkzeuge));
  teile.push("", `## ${hauptDatei} (aktueller Inhalt)`, "", inhalt.trim() || "(leer)");
  return teile.filter((t, i) => t !== "" || teile[i - 1] !== "").join("\n");
}

/** Hinweis mit der nächsten Nachricht, wenn PROJEKT.md sich seit Beginn der Sitzung geändert hat */
export function hauptDateiGeaendertText(inhalt: string): string {
  return `${hauptDatei} wurde inzwischen geändert (von David oder in einem anderen Chat des Projekts). Aktueller Inhalt:\n\n${inhalt.trim()}`;
}
