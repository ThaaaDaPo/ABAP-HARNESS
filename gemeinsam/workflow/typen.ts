// Typen des Workflow-Moduls (Version 3: fünf Bausteine). Server und Oberfläche teilen sie.
//
// Ein Workflow ist ein kleiner Graph aus genau fünf Bausteintypen: Start, Input, Agent, Orchestrator,
// Output. Die Reihenfolge ergibt sich aus den Verbindungen, nie aus der Position auf der Fläche.
// Fachliche Arbeit (Jira, SAP, Confluence …) machen ausschließlich Agenten mit ihren eigenen Tools –
// die Engine kennt keine Fachlogik, keine Bedingungen, keine Schleifen und keine Ausdrücke.
//
// Daten fließen ohne Zuordnung: Ein Agent oder Orchestrator bekommt automatisch die Eingaben und die
// Ergebnisse aller Bausteine vor ihm. Der Mensch beschreibt das Ziel, die KI organisiert den Weg.
import type { AblaufKnoten } from "../ablauf.ts";
import type { DateiArt, PostfachEintrag, VerbrauchSumme } from "../typen.ts";

// ---------------------------------------------------------------------------------------------
// Datenschema für strukturierte Ergebnisse: eine kleine, verständliche Teilmenge von JSON Schema
// ---------------------------------------------------------------------------------------------

/** text, zahl (Kommazahl), ganzzahl, ja_nein, auswahl (Text mit festen Werten), liste, objekt, beliebig. */
export type DatenTyp = "text" | "zahl" | "ganzzahl" | "ja_nein" | "auswahl" | "liste" | "objekt" | "beliebig";

export interface DatenSchema {
  typ: DatenTyp;
  beschreibung?: string;
  /** Nur bei auswahl: die erlaubten Werte */
  werte?: string[];
  /** Nur bei liste: Schema eines Elements (fehlt = beliebig) */
  element?: DatenSchema;
  /** Nur bei objekt: die bekannten Felder (fehlt = beliebige Felder) */
  felder?: SchemaFeld[];
}

export interface SchemaFeld extends DatenSchema {
  name: string;
  /** Verständliche Bezeichnung für die Oberfläche; leer = name */
  titel?: string;
  pflicht: boolean;
}

// ---------------------------------------------------------------------------------------------
// Bausteine
// ---------------------------------------------------------------------------------------------

export type KnotenTyp = "start" | "input" | "agent" | "orchestrator" | "output";

export interface KnotenBasis<T extends KnotenTyp, K> {
  /** Stabil; daran hängen Verbindungen, Stapel-Quellen und das Protokoll */
  id: string;
  typ: T;
  /** Anzeigename, frei änderbar */
  name: string;
  /** Nur für die Darstellung */
  position: { x: number; y: number };
  /** Kurze Notiz für Menschen, wird nicht ausgeführt */
  notiz?: string;
  konfiguration: K;
}

/**
 * uhrzeit: an den angehakten Wochentagen (0 = Sonntag … 6 = Samstag) zur Uhrzeit.
 * intervall: alle N Minuten, gezählt ab dem Start der App.
 * Nur solange die App läuft; verpasste Zeitpunkte werden verworfen (E-70).
 */
export type Zeitplan = { art: "uhrzeit"; uhrzeit: string; wochentage: number[] } | { art: "intervall"; minuten: number };

/** Start: wie der Workflow ausgelöst wird – mehrere Wege gleichzeitig möglich. Keine Verarbeitung. */
export interface StartKonfiguration {
  manuell: boolean;
  /** Ein Agent darf ihn als Tool starten, wenn er ihm zugeordnet ist (Agenten-Seite) */
  durchAgent: boolean;
  zeitplan: Zeitplan | null;
}

/** Art eines Eingabefelds. datei: eine Textdatei (z. B. .txt, .md, .csv, .json, .abap), ihr Inhalt geht an die Agenten. */
export type EingabeArt = "text" | "langtext" | "zahl" | "ja_nein" | "auswahl" | "datei";

export interface EingabeFeld {
  /** Bezeichner, unter dem der Wert weitergegeben wird (Buchstaben, Ziffern, _) */
  name: string;
  titel: string;
  art: EingabeArt;
  pflicht: boolean;
  beschreibung?: string;
  /** Nur bei auswahl */
  werte?: string[];
  /** Gilt, wenn beim Start nichts mitgegeben wird (bei zeitgesteuerten Läufen immer). Nicht bei Dateien. */
  standard?: string | number | boolean;
}

/**
 * Eine hochgeladene Datei als Eingabewert. `inhalt` ist ihr Text – bei PDF, Office usw. ausgelesen, bei
 * Bildern und nicht lesbaren Dateien leer. Die übrigen Angaben gibt es seit 2026-12-07 (beliebige
 * Dateiarten); bei älteren Läufen fehlen sie.
 */
export interface EingabeDatei {
  dateiname: string;
  inhalt: string;
  art?: DateiArt;
  /** Bytes */
  groesse?: number;
  /** Wo das Original liegt (absolut) – Bilder gehen von dort als Bild an die Agenten */
  pfad?: string;
  bildFuersModell?: boolean;
  hinweis?: string | null;
}

/** Input: Texte, Dateien und Parameter, die beim Start abgefragt und an die folgenden Bausteine weitergegeben werden. */
export interface InputKonfiguration {
  felder: EingabeFeld[];
}

/** Was ein Agent bzw. Orchestrator abliefert: freier Text oder eine feste, geprüfte Struktur. */
export type ErgebnisForm = { art: "text" } | { art: "struktur"; felder: SchemaFeld[] };

/**
 * Stapelverarbeitung: Der Baustein läuft für jedes Element einer Liste aus einem vorherigen Baustein
 * einmal – als eigenständige Teilausführung, höchstens `parallel` gleichzeitig.
 */
export interface Stapel {
  /** Kennung des Bausteins, der die Liste liefert */
  quelle: string;
  /** Feld seines Ergebnisses, das die Liste ist; leer = das Ergebnis selbst ist die Liste */
  feld: string;
  /** 1 bis 5 */
  parallel: number;
}

/** Agent: ein vorhandener Agent (mit seinen Skills, Instructions, Modell und Tools) bekommt eine Aufgabe. */
export interface AgentKonfiguration {
  agentId: string;
  /** Was der Agent in diesem Workflow tun soll */
  aufgabe: string;
  ergebnis: ErgebnisForm;
  stapel: Stapel | null;
}

/**
 * Orchestrator: ein Agent, der andere beauftragen darf (Agenten-Seite), verfolgt ein Ziel und beauftragt
 * dafür selbst seine Agenten – in der Reihenfolge, die er für richtig hält. Er bewertet ihre Ergebnisse,
 * kann erneut beauftragen und auf Fehler reagieren. Welche Agenten, welches Modell und wie viele
 * Aufträge höchstens, steht beim Agenten – so ist er im Chat und im Workflow derselbe.
 */
export interface OrchestratorKonfiguration {
  /** Ein Agent mit „darf beauftragen“ */
  agentId: string;
  ziel: string;
  /** Anforderungen und Qualitätskriterien (optional) */
  anforderungen: string;
  ergebnis: ErgebnisForm;
  stapel: Stapel | null;
}

export type Darstellung = "markdown" | "tabelle" | "datei";

/** Output: wie ein Ergebnis am Ende dargestellt wird. Mehrere Outputs ergeben mehrere Abschnitte. */
export interface OutputKonfiguration {
  /** Kennung des Bausteins, dessen Ergebnis gezeigt wird */
  quelle: string;
  /** Nur dieses Feld seines Ergebnisses; leer = das ganze Ergebnis */
  feld: string;
  darstellung: Darstellung;
  /** Tabelle: Spalten (Feldnamen) in dieser Reihenfolge; leer = alle Felder */
  spalten: string[];
  /** Datei: Name ohne Endung */
  dateiname: string;
  dateiformat: "md" | "csv" | "json";
}

export type StartKnoten = KnotenBasis<"start", StartKonfiguration>;
export type InputKnoten = KnotenBasis<"input", InputKonfiguration>;
export type AgentKnoten = KnotenBasis<"agent", AgentKonfiguration>;
export type OrchestratorKnoten = KnotenBasis<"orchestrator", OrchestratorKonfiguration>;
export type OutputKnoten = KnotenBasis<"output", OutputKonfiguration>;

export type Knoten = StartKnoten | InputKnoten | AgentKnoten | OrchestratorKnoten | OutputKnoten;

export type KnotenVon<T extends KnotenTyp> = Extract<Knoten, { typ: T }>;

/** Verbindung: `nach` läuft nach `von` und bekommt dessen Ergebnis. */
export interface Kante {
  id: string;
  von: string;
  nach: string;
}

// ---------------------------------------------------------------------------------------------
// Der Workflow
// ---------------------------------------------------------------------------------------------

export interface AusfuehrungsEinstellungen {
  /** Höchstverbrauch eines Laufs in AI-Credits (E-69) */
  creditLimit: number;
  /** Höchstdauer eines Laufs in Minuten (aktive Zeit und Warten zusammen); 0 = ohne */
  zeitlimitMinuten: number;
}

/** Inhalt einer Workflow-Datei <kennung>.workflow.json */
export interface WorkflowDefinition {
  version: 3;
  name: string;
  /** Wofür der Workflow da ist. Liest auch der Agent, wenn er ihn starten darf. */
  beschreibung: string;
  /** Inaktive Workflows starten nicht per Zeitplan oder Agent; manuell schon. */
  aktiv: boolean;
  einstellungen: AusfuehrungsEinstellungen;
  knoten: Knoten[];
  kanten: Kante[];
}

export interface Befund {
  schwere: "fehler" | "warnung";
  /** Betroffener Baustein; fehlt = der Workflow als Ganzes */
  knoten?: string;
  text: string;
}

// ---------------------------------------------------------------------------------------------
// Läufe
// ---------------------------------------------------------------------------------------------

/**
 * laeuft, wartet (mindestens eine Teilausführung wartet auf eine Freigabe oder Antwort), erfolgreich,
 * fehlgeschlagen, abgebrochen, unterbrochen (App beendet; lässt sich fortsetzen)
 */
export type LaufStatus = "laeuft" | "wartet" | "erfolgreich" | "fehlgeschlagen" | "abgebrochen" | "unterbrochen";

export type LaufAusloeser = "manuell" | "agent" | "zeitplan";

/** Status eines Schritts im Protokoll */
export type SchrittStatus = "laeuft" | "wartet" | "fertig" | "fehler" | "abgebrochen";

/** technisch (Sitzung, Server), validierung (Ergebnis passt nicht), abbruch, eingabe (Daten fehlen oder passen nicht) */
export type FehlerArt = "technisch" | "validierung" | "abbruch" | "eingabe";

/** Ein Abschnitt des Endergebnisses – erzeugt von einem Output-Baustein. Kein HTML, kein Code. */
export type ErgebnisAbschnitt =
  | { titel: string; darstellung: "markdown"; text: string }
  | { titel: string; darstellung: "tabelle"; spalten: string[]; zeilen: Record<string, unknown>[] }
  | { titel: string; darstellung: "datei"; dateiname: string; mime: string; inhalt: string };

export interface WorkflowLauf {
  nr: number;
  workflowId: string;
  workflowName: string;
  ausloeser: LaufAusloeser;
  status: LaufStatus;
  eingaben: Record<string, unknown>;
  /** Woran der Lauf gerade ist (Name des Bausteins) */
  aktuellerSchritt: string;
  /** Die Abschnitte der Output-Bausteine; bei Läufen im alten Format beliebig */
  ergebnis: unknown;
  fehler: string | null;
  gestartetAm: string;
  beendetAm: string | null;
  /** Aus diesem Chat gestartet: Freigaben erscheinen dort (E-68) */
  chatAufgabeId: string | null;
  /** Ein Agent in diesem Lauf hat ihn gestartet */
  elternLauf: number | null;
  creditLimit: number;
  verbrauch: VerbrauchSumme;
  /** Probelauf: Jedes verändernde Tool braucht in diesem Lauf eine Freigabe, egal welche Regel gilt */
  probelauf: boolean;
}

/**
 * Ein Eintrag im Protokoll: ein Baustein (ebene 0), eine Teilausführung eines Stapels oder ein Auftrag
 * des Orchestrators (ebene 1, bei Aufträgen in Stapeln 2).
 */
export interface LaufSchritt {
  nr: number;
  /** Stelle im Ablauf, z. B. "bewerten[2]" oder "orchestrator/auftrag3" */
  schluessel: string;
  knotenId: string;
  /** Bausteintyp, "element" (Teilausführung eines Stapels) oder "auftrag" (Auftrag des Orchestrators) */
  typ: KnotenTyp | "element" | "auftrag" | string;
  name: string;
  /** Stapel: "3/10"; Auftrag: laufende Nummer; sonst leer */
  durchlauf: string;
  ebene: number;
  status: SchrittStatus;
  fehlerArt: FehlerArt | null;
  eingabe: unknown;
  ergebnis: unknown;
  /** Antworten und Meldungen der KI für die Fehleranalyse */
  roh: unknown;
  meldung: string | null;
  versuche: number;
  /** Agent bzw. Orchestrator: die Aufgabe mit dem Verlauf */
  aufgabeId: string | null;
  gestartetAm: string;
  beendetAm: string | null;
}

/** Antwort von GET /api/workflow-laeufe/:nr */
export interface LaufMitSchritten {
  lauf: WorkflowLauf;
  /** Definition, mit der der Lauf arbeitet (Snapshot). Null bei Läufen im alten Format. */
  definition: WorkflowDefinition | null;
  schritte: LaufSchritt[];
  postfach: PostfachEintrag[];
  /** Der Ablauf-Baum: wer was getan hat und gerade tut (V-36) */
  ablauf: AblaufKnoten[];
}

/** Ein Workflow in der Liste */
export interface WorkflowInfo {
  /** Dateiname ohne .workflow.json */
  id: string;
  /** Null, wenn die Datei nicht lesbar oder nicht kompatibel ist (dann steht der Grund in fehler) */
  definition: WorkflowDefinition | null;
  fehler: string | null;
  /** Datei aus einer früheren Version (Schrittliste oder Builder mit Tool-Bausteinen) – bleibt unverändert liegen */
  inkompatibel: boolean;
  befunde: Befund[];
  /** Agenten, die ihn starten dürfen */
  agenten: string[];
  letzterLauf: { nr: number; status: LaufStatus; gestartetAm: string } | null;
}

/** Was der Builder über die Umgebung wissen muss (GET /api/workflows/umgebung). */
export interface BuilderUmgebung {
  /** `beauftragt`: Kennungen der Agenten, die er beauftragen darf – nicht leer = Orchestrator */
  agenten: { id: string; name: string; beschreibung: string; beauftragt: string[]; maxAuftraege: number }[];
}
