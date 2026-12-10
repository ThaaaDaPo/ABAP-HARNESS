// Projekte (seit 2026-12-10): ein Thema mit eigenen Chats und einem Gedächtnis aus Markdown-Dateien,
// das über Chats hinweg gilt. Typen und Namen, die Server und Oberfläche gemeinsam brauchen.

/**
 * Die Projekt-Werkzeuge. Jeder Agent bekommt sie in Projekt-Chats – auf der Agenten-Seite einzeln
 * abschaltbar. Die Beschreibungen, wie das Modell sie bekommt, stehen in server/projekte/projekt-werkzeuge.ts.
 */
export const alleProjektWerkzeuge = ["projekt_lesen", "projekt_suchen", "projekt_schreiben", "projekt_ersetzen"] as const;

export type ProjektWerkzeug = (typeof alleProjektWerkzeuge)[number];

/** Die Datei, die jeder Agent im Projekt vollständig mitbekommt (Inhaltsverzeichnis und Stand) */
export const hauptDatei = "PROJEKT.md";

export interface ProjektDaten {
  name: string;
  beschreibung: string;
  /** Gelten für alle Agenten, die im Projekt arbeiten – hinter ihren eigenen Instructions */
  instructions: string;
}

export interface Projekt extends ProjektDaten {
  id: string;
  erstelltAm: string;
}

/** Eine Datei im Projektordner */
export interface ProjektDatei {
  /** Relativ zum Projektordner, mit / getrennt, z. B. "notizen/tabellen.md" oder "quellen/spec.docx" */
  pfad: string;
  groesse: number;
  /** "gedaechtnis": Markdown, das Agenten und David schreiben; "quelle": hochgeladen, nur lesen */
  art: "gedaechtnis" | "quelle";
  /** Bei Quellen, die keine Textdateien sind: Pfad des ausgelesenen Texts (…/<name>.txt), sonst null */
  textPfad: string | null;
  geaendertAm: string;
}

/** Ein Projekt-Werkzeug, wie das Modell es bekommt (zum Anzeigen) */
export interface WerkzeugBeschreibung {
  name: string;
  beschreibung: string;
  parameter: Record<string, unknown>;
}

/** Alles zur Projektseite */
export interface ProjektAnsicht {
  projekt: Projekt;
  dateien: ProjektDatei[];
  /** Was ein Agent mit allen Projekt-Werkzeugen am Anfang einer Sitzung zusätzlich im Systemprompt bekommt */
  kontext: string;
  werkzeuge: WerkzeugBeschreibung[];
}
