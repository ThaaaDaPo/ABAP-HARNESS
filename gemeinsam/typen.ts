// Typen, die Server und Oberfläche gemeinsam nutzen.
// Hier stehen nur Typen, kein ausführbarer Code: Beide Seiten binden die Datei mit
// `import type` ein, dadurch verschwindet der Import beim Ausführen vollständig.
import type { LaufStatus } from "./workflow/typen.ts";

/**
 * Wo eine Aufgabe gerade steht:
 * - bereit:      wartet auf eine Nachricht von David
 * - eingereiht:  Arbeit liegt in der Warteschlange und kommt dran, sobald der laufende Schritt im Chat fertig ist
 * - arbeitet:    der Agent arbeitet daran
 * - wartet:      wartet auf das Postfach (Freigabe oder Antwort auf eine Rückfrage)
 * - erledigt:    abgeschlossen, z. B. nach der Freigabe zum Abschluss
 * - abgebrochen: im Postfach verworfen
 */
export type AufgabenStatus = "bereit" | "eingereiht" | "arbeitet" | "wartet" | "erledigt" | "abgebrochen";

/** Eine Aufgabe ist ein Gespräch mit einem Agenten: ein Chat oder ein KI-Schritt eines Workflows. */
export interface Aufgabe {
  id: string;
  titel: string;
  status: AufgabenStatus;
  erstelltAm: string;
  /** Der Agent, der den Chat bearbeitet. Im laufenden Chat wechselbar (E-56). */
  agentId: string;
  /**
   * Modell des Chats (E-51), unter dem Eingabefeld gewählt. Neue Chats übernehmen die zuletzt gewählte (E-115).
   * Gilt für Davids Nachrichten; Aufträge (vom Sprachassistenten, Orchestrator, Workflow) nutzen das Modell des Agenten.
   */
  modellWahl: ModellWahl;
  /**
   * Nur bei Unter-Chats (ein Orchestrator hat diesen Agenten beauftragt): die Aufgabe des Auftraggebers.
   * Die Seitenleiste hängt den Unter-Chat darunter.
   */
  auftraggeberId?: string;
  /** Der Chat gehört zu diesem Projekt (bei Unter-Chats: das Projekt ihres Chats). Fehlt bei normalen Chats. */
  projektId?: string;
}

/** Welches Modell benutzt wird. Gilt ab der nächsten Nachricht. */
export interface ModellWahl {
  /** Leer = automatische Auswahl von Copilot */
  modell: string;
  /** Thinking Effort, z. B. "high". Leer = Standard des Modells */
  denkaufwand: string;
  /** "lang" nur bei Modellen mit langem Kontext */
  kontext: "standard" | "lang";
}

/** Ein Modell, wie die Laufzeit es anbietet (bei Copilot aus listModels). */
export interface ModellInfo {
  id: string;
  name: string;
  /** Mögliche Stufen für den Thinking Effort. Leer = nicht einstellbar */
  denkStufen: string[];
  standardDenkStufe: string | null;
  /** Größe des Context Windows in Tokens (Standard), falls bekannt */
  kontextStandard: number | null;
  /** Das Modell bietet zusätzlich einen langen Kontext an */
  langerKontext: boolean;
  /** Größe des langen Context Windows in Tokens, falls bekannt */
  kontextLang: number | null;
  /** Kostenfaktor gegenüber dem Basismodell, falls bekannt */
  multiplikator: number | null;
  /** Preise je 1 Mio. Tokens, falls Copilot sie nennt */
  preise: ModellPreise | null;
  /** Preise im langen Context Window – gelten dort statt `preise` */
  preiseLang: ModellPreise | null;
}

/** AI-Credits je 1 Mio. Tokens. Fehlt eine Angabe, ist sie null. */
export interface ModellPreise {
  eingabe: number | null;
  ausgabe: number | null;
  /** Aus dem Cache gelesene Eingabe */
  cacheLesen: number | null;
  /** In den Cache geschriebene Eingabe */
  cacheSchreiben: number | null;
}

/** Was für eine Datei David angehängt hat – danach richtet sich, was der Agent davon bekommt. */
export type DateiArt = "text" | "dokument" | "tabelle" | "praesentation" | "bild" | "sonstige";

/** Eine angehängte Datei, wie sie im Arbeitsordner der Aufgabe liegt */
export interface AngehaengteDatei {
  name: string;
  /** Bytes */
  groesse: number;
  art: DateiArt;
  /** Relativ zum Arbeitsordner der Aufgabe, mit /, z. B. eingaben/bericht.docx */
  pfad: string;
  /** Ausgelesener Text daneben (nur wenn die Datei selbst kein Text ist), z. B. eingaben/bericht.docx.txt */
  textPfad: string | null;
  /** Länge des ausgelesenen Texts in Zeichen; null = kein Text */
  zeichen: number | null;
  /** Bild, das als Bild ans Modell geht */
  bildFuersModell: boolean;
  /** z. B. „Altes Office-Format wird nicht ausgelesen …“ */
  hinweis: string | null;
}

/** So kommt eine Datei vom Browser: Name und Inhalt als Base64 */
export interface HochgeladeneDatei {
  name: string;
  base64: string;
}

/** Alles, was während einer Aufgabe passiert. */
export type Ereignis =
  /** `quelle` "sprache": Der Sprachassistent hat die Aufgabe aus dem Gespräch an den Agenten des Chats gegeben */
  | { art: "nutzer_nachricht"; text: string; dateien?: AngehaengteDatei[]; quelle?: "sprache" }
  | { art: "agent_nachricht"; text: string }
  /** Ein Stück Text, während der Agent noch schreibt. Wird nur live gezeigt, nicht gespeichert. */
  | { art: "agent_schreibt"; textTeil: string }
  /** Ein Stück vom Denken des Modells (Reasoning), solange es denkt. Nur live. */
  | { art: "agent_denkt"; textTeil: string }
  /** Ein fertiger Gedankengang des Modells – im Chat Teil des Prozesses, nicht der Antwort */
  | { art: "gedanke"; text: string }
  /** Was der Agent laut Copilot gerade vorhat (kurzer Satz). Nur live. */
  | { art: "absicht"; text: string }
  /** Welches Modell geantwortet hat (Copilot meldet das nach jedem Modellaufruf). */
  | { art: "modell"; modell: string }
  /** Copilot hat dem Gespräch einen Titel gegeben (session.title_changed). Wird nicht gespeichert, sondern zum Titel des Chats. */
  | { art: "titel"; titel: string }
  /**
   * Welcher Agent den Lauf bearbeitet (zu Beginn jedes Laufs). `modellVomAgenten`: Er arbeitet mit dem
   * Modell des Agenten statt mit dem des Chats, weil er beauftragt wurde (Sprachassistent, Workflow …, E-115).
   */
  | { art: "agent"; agentId: string; name: string; modellVomAgenten?: boolean }
  /**
   * Verbrauch eines einzelnen Modellaufrufs, wie die Laufzeit ihn meldet. Wird nicht als Ereignis
   * gespeichert, sondern in der Tabelle verbrauch; am Ende des Laufs folgt die Summe (lauf_verbrauch).
   */
  | ({ art: "verbrauch" } & ModellAufrufVerbrauch)
  /** Summe eines Laufs (eine Nachricht bis der Agent fertig ist) – klein unter der Antwort */
  | ({ art: "lauf_verbrauch" } & VerbrauchSumme)
  /** Was der laufende Lauf bisher verbraucht hat – nach jedem Modellaufruf, nur live (nicht gespeichert) */
  | ({ art: "verbrauch_bisher" } & VerbrauchSumme)
  | { art: "tool_start"; aufrufId: string; toolName: string; argumente: unknown }
  | { art: "tool_ende"; aufrufId: string; erfolgreich: boolean; ergebnis: string }
  /** Ein Eintrag wurde ins Postfach gelegt (Freigabe nötig, Meldung oder Rückfrage). */
  | {
      art: "postfach";
      postfachNr: number;
      eintragsArt: PostfachArt;
      toolName: string;
      /** Der Tool-Aufruf, zu dem der Vorschlag gehört – im Chat zeigt die Karte ihn statt der Tool-Karte */
      aufrufId?: string;
    }
  /** David hat im Postfach gehandelt (freigegeben, verworfen, geantwortet …). */
  | { art: "postfach_aktion"; postfachNr: number; text: string; details?: string }
  /** Ein Lauf wurde abgebrochen (Knopf „Abbrechen“ oder Neustart der App mitten im Lauf). */
  | { art: "abbruch"; text: string }
  /** Hinweis der App im Verlauf, z. B. „neue Sitzung mit Übergabenotiz“ */
  | { art: "hinweis"; text: string }
  /** Was die App vor Davids Nachricht an den Agenten gehängt hat (Hinweise nach Keep/Undo, Übergabenotiz) – damit nichts unsichtbar bleibt */
  /**
   * `projekt`: Projektkontext im Systemprompt einer neuen Sitzung (Gedächtnis, Instructions, Regeln) – nur
   * zur Anzeige, er geht nicht mit der Nachricht. Ein geänderter Stand von PROJEKT.md geht als `hinweis` mit.
   */
  | { art: "mitgeschickt"; hinweis: string; notiz: string; projekt?: string }
  /** Statuswechsel der Aufgabe. Wird nur live gezeigt, nicht gespeichert. */
  | { art: "status"; status: AufgabenStatus }
  /** Der Agent hat aus dem Chat einen Workflow gestartet – im Chat steht dann eine Karte mit dem Stand. */
  | { art: "workflow_lauf"; laufNr: number; workflowName: string }
  /** Ein Orchestrator im Chat hat einen Agenten beauftragt – im Chat steht eine Karte mit Auftrag, Stand und Verlauf. */
  | { art: "auftrag_start"; auftragId: string; aufgabeId: string; agentName: string; auftrag: string }
  /**
   * `abgebrochen`: David hat den beauftragten Agenten angehalten. `aenderungIds`: ABAP-Änderungen, die der
   * Beauftragte (und wen er selbst beauftragt hat) in diesem Auftrag gemacht hat – für Keep/Undo beim Auftraggeber
   */
  | { art: "auftrag_ende"; auftragId: string; erfolgreich: boolean; ergebnis: string; abgebrochen?: boolean; aenderungIds?: string[] }
  /** David hat eine Änderung des ADT-MCP im Chat rückgängig gemacht bzw. das neue Objekt gelöscht. */
  | { art: "adt_zurueckgenommen"; aenderungId: string; text: string }
  /** David hat Änderungen an einem Objekt behalten („Keep“): gespeichert, falls nötig, und aktiviert */
  | { art: "adt_behalten"; objekt: string; aenderungIds: string[]; text: string }
  /** David hat ungespeicherte Änderungen an einem Objekt im Arbeitsordner verworfen */
  | { art: "adt_entwurf_verworfen"; objekt: string; text: string }
  /** Der Agent hat seinen Plan gesetzt bzw. abgehakt (plan_setzen) – steht rechts in der Chat-Spalte */
  | { art: "plan"; schritte: PlanSchritt[] }
  /** Der Agent stellt eine Datei aus seinem Arbeitsordner zum Download bereit (datei_bereitstellen) */
  | { art: "datei_bereitgestellt"; datei: BereitgestellteDatei }
  /** Der Agent schreibt gleich eine Datei im Arbeitsordner – die Chat-Spalte lädt neu. Nur live. */
  | { art: "datei_geaendert"; pfad: string }
  /** Füllstand des Context Windows, wie Copilot ihn meldet (session.usage_info). Nur live. */
  | { art: "kontext"; aktuell: number; grenze: number }
  | { art: "fehler"; meldung: string };

/** Ein Schritt im Plan des Agenten */
export interface PlanSchritt {
  text: string;
  status: "offen" | "laeuft" | "erledigt";
}

/** Eine Datei, die der Agent im Chat zum Download bereitgestellt hat */
export interface BereitgestellteDatei {
  /** Relativ zum Arbeitsordner der Aufgabe, mit / */
  pfad: string;
  name: string;
  /** Bytes */
  groesse: number;
  beschreibung: string | null;
}

/**
 * Eine Datei, die der Agent in seinem Arbeitsordner angelegt oder geändert hat. Vorher ist der Stand vor
 * seiner ersten Änderung in diesem Chat, nachher der Stand jetzt auf der Platte.
 */
export interface DateiStand {
  pfad: string;
  /** Vor der ersten Änderung gab es die Datei nicht */
  neu: boolean;
  /** Inzwischen nicht mehr da */
  geloescht: boolean;
  /** Zeilen dazu bzw. weg; null, wenn kein Text (zu groß, binär) */
  rein: number | null;
  raus: number | null;
  geaendertAm: string;
}

/** Vorher und nachher einer Datei als Text; null = gab es nicht bzw. nicht als Text lesbar */
export interface DateiVergleich {
  pfad: string;
  vorher: string | null;
  nachher: string | null;
}

/** Füllstand des Context Windows eines Chats */
export interface KontextStand {
  aktuell: number;
  grenze: number;
}

/** Ein Ereignis, wie es in der Datenbank liegt. */
export type GespeichertesEreignis = Ereignis & { nr: number; zeitpunkt: string };

/** Antwort von GET /api/aufgaben/:id */
export interface AufgabeMitVerlauf {
  aufgabe: Aufgabe;
  ereignisse: GespeichertesEreignis[];
  /** Vorschläge und Rückfragen des Chats – im Chat freigegeben bzw. beantwortet (E-52) */
  postfach: PostfachEintrag[];
  /** Was der Chat bisher verbraucht hat */
  verbrauch: VerbrauchSumme;
  /** Was gerade live mitläuft (null, wenn der Agent nicht arbeitet) – damit beim Zurückwechseln nichts fehlt */
  live: LiveStand | null;
  /** Füllstand des Context Windows aus dem letzten Lauf (nur seit dem Start der App bekannt) */
  kontext: KontextStand | null;
}

/**
 * Der Teil eines laufenden Laufs, der nur live kommt und nicht im Verlauf steht: Text und Denken, solange
 * sie entstehen, die aktuelle Absicht und der Verbrauch bisher. Der Server merkt ihn sich je Aufgabe.
 */
export interface LiveStand {
  text: string;
  denken: string;
  absicht: string;
  verbrauch: VerbrauchSumme | null;
}

// ---------------------------------------------------------------------------------------------
// MCP-Server und Tool-Gateway
// ---------------------------------------------------------------------------------------------

/**
 * Was das Tool-Gateway mit einem Aufruf macht:
 * - erlauben:   wird ausgeführt
 * - melden:     wird ausgeführt, im Postfach erscheint eine Meldung
 * - freigabe:   wird NICHT ausgeführt, sondern als Vorschlag ins Postfach gelegt
 * - verbieten:  wird dem Agenten gar nicht angeboten und abgelehnt
 */
export type ToolRegel = "erlauben" | "melden" | "freigabe" | "verbieten";

/**
 * Wo ein Agent arbeitet – danach richtet sich die Regel (gemeinsam/regeln.ts):
 * - chat:        im Chat und als dort beauftragter Agent; David sitzt meist davor
 * - hintergrund: in einer geplanten Aufgabe oder einem Workflow (auch dort beauftragte Agenten)
 */
export type Umgebung = "chat" | "hintergrund";

export type PostfachArt = "freigabe" | "meldung" | "rueckfrage";

/**
 * - offen:                 wartet auf David
 * - fehlgeschlagen:        freigegeben, aber die Ausführung ging schief; kann erneut freigegeben werden
 * - freigegeben:           von der Plattform ausgeführt
 * - verworfen:             nicht ausgeführt, Aufgabe abgebrochen
 * - aenderung_angefordert: nicht ausgeführt, der Agent überarbeitet
 * - beantwortet:           Rückfrage oder Meldung beantwortet
 * - zur_kenntnis:          Meldung gelesen
 */
export type PostfachStatus =
  | "offen"
  | "fehlgeschlagen"
  | "freigegeben"
  | "verworfen"
  | "aenderung_angefordert"
  | "beantwortet"
  | "zur_kenntnis";

/** Ein Postfach-Eintrag, wie die Oberfläche ihn bekommt. */
export interface PostfachEintrag {
  nr: number;
  aufgabeId: string;
  aufgabeTitel: string;
  art: PostfachArt;
  /** Bei Rückfragen leer */
  server: string;
  tool: string;
  /** Bei Rückfragen { frage } */
  argumente: unknown;
  /** Meldung: was das Tool geliefert hat. Freigabe: Ergebnis der Ausführung. */
  ergebnis: string | null;
  /** Davids Antwort oder Änderungswunsch */
  antwort: string | null;
  status: PostfachStatus;
  erstelltAm: string;
  erledigtAm: string | null;
  /** Gehört zu diesem Workflow-Lauf (Agent oder Orchestrator darin). Null bei Chats. */
  workflowLauf: number | null;
  /** Gehört zum Lauf dieser geplanten Aufgabe (oder einem darin beauftragten Agenten). Sonst null. */
  geplantId: string | null;
  /** Nur auf der Postfach-Seite: woher der Eintrag kommt und was der Agent gerade tat */
  kontext?: PostfachKontext;
}

/**
 * Aus welchem Zusammenhang ein Agent ein Tool aufruft bzw. fragt – damit David im Postfach versteht,
 * warum ein Eintrag da ist, ohne den Lauf zu öffnen. Steht so im Verlauf der Aufgabe; nichts davon ist KI-erzeugt.
 */
export interface PostfachKontext {
  quelle: { art: "geplant"; name: string } | { art: "workflow"; name: string; lauf: number } | { art: "chat"; name: string };
  /** Der Agent, der das Tool aufrufen will bzw. fragt */
  agent: string | null;
  /** Ein anderer Agent hat ihn beauftragt (Orchestrator): dessen Name */
  beauftragtVon: string | null;
  /** Die letzte Nachricht an den Agenten vor dem Aufruf: Prompt, Auftrag oder Eingabe des Workflow-Schritts (gekürzt) */
  auftrag: string | null;
  /** Was der Agent zuletzt geschrieben oder gedacht hat, bevor er das Tool aufrief (gekürzt) */
  anlass: string | null;
  /** Tools, die er seit dieser Nachricht schon aufgerufen hat (höchstens die letzten acht); ok = null: ohne Ergebnis */
  vorher: { tool: string; ok: boolean | null }[];
}

/**
 * Live-Hinweis an alle Fenster: Aufgaben oder Postfach haben sich geändert, bitte neu laden.
 * lauf_status: Ein Workflow-Lauf hat seinen Status gewechselt – für Benachrichtigungen und den Zähler.
 */
export type UebersichtsEreignis =
  | { bereich: "aufgaben" }
  | { bereich: "postfach" }
  | { bereich: "adt" }
  | { bereich: "workflows" }
  | { bereich: "lauf_status"; nr: number; workflowName: string; status: LaufStatus }
  /** Im Ablauf-Baum hat sich etwas getan: bei einer Aufgabe dieses Laufs bzw. einem beauftragten Agenten dieses Chats */
  | { bereich: "ablauf"; lauf?: number; chat?: string }
  /** Ein Modellaufruf hat etwas verbraucht (Seite Verbrauch lädt neu) */
  | { bereich: "verbrauch" }
  | { bereich: "projekte"; id?: string }
  /** Geplante Aufgaben oder ihre Läufe haben sich geändert (Seite lädt neu) */
  | { bereich: "geplant"; id?: string }
  /** Ein Lauf einer geplanten Aufgabe ist fertig, wartet auf das Postfach oder ist abgebrochen – für Benachrichtigungen */
  | { bereich: "geplant_status"; geplantId: string; aufgabeId: string; name: string; stand: "wartet" | "fertig" | "fehler" | "abgebrochen" };

/** Ein Tool, wie der MCP-Server es beim Auslesen beschreibt. */
export interface McpTool {
  name: string;
  beschreibung: string;
  /** Der Server sagt, das Tool ändert nichts (MCP-Angabe readOnlyHint). Nur ein Hinweis. */
  nurLesend: boolean;
}

/** stdio: die App bzw. Copilot startet den Server als Prozess; http/sse: er läuft schon und ist über eine Adresse erreichbar */
export type McpArt = "stdio" | "http" | "sse";

/**
 * Ein MCP-Server: aus mcp.json (Format wie GitHub Copilot, server/mcp/mcp-datei.ts) oder eingebaut (ADT).
 * Die Felder heißen in der Datei wie bei Copilot: type, command, args, env, cwd, url, headers.
 */
export interface McpServerDaten {
  /** Name in mcp.json, z. B. "jira". Copilot nennt die Tools dann "jira-ticket_lesen". */
  schluessel: string;
  /** Anzeigename – bei Servern aus mcp.json derselbe wie der Schlüssel */
  name: string;
  /** Fehlt = stdio (so waren alle Server vor HTTP) */
  art?: McpArt;
  /**
   * Nur stdio. In Argumenten, Umgebung und Arbeitsordner wird {workspace} durch den Arbeitsordner der
   * Aufgabe ersetzt, für die der Server läuft.
   */
  befehl: string;
  argumente: string[];
  umgebung: Record<string, string>;
  /** cwd. Leer = Projektordner */
  arbeitsordner: string;
  /** Nur http/sse: Adresse des Servers, z. B. https://mcp.firma.de/mcp */
  url?: string;
  /** Nur http/sse: zusätzliche Kopfzeilen, z. B. Authorization */
  kopfzeilen?: Record<string, string>;
}

/** Ein eingetragener Server, wie die MCP-Seite ihn zeigt. Die Regeln stehen beim Agenten. */
export interface McpServer extends McpServerDaten {
  /** Zuletzt ausgelesene Tools. Leer, solange noch nie ausgelesen. */
  tools: McpTool[];
  toolsGelesenAm: string | null;
  /** Fehler beim letzten Auslesen */
  leseFehler: string | null;
  /** Namen der Agenten, die den Server benutzen dürfen */
  agenten: string[];
  /** Von der App mitgebracht (ADT): eigenes Formular, steht nicht in mcp.json */
  eingebaut: boolean;
}

/** Die MCP-Seite: Datei mcp.json zum Bearbeiten und alle Server, die die App kennt. */
export interface McpUebersicht {
  /** Voller Pfad der Datei */
  datei: string;
  /** Inhalt, wie er in der Datei steht (leer, wenn es sie noch nicht gibt) */
  text: string;
  /** Was an der Datei nicht stimmt; betroffene Einträge benutzt die App nicht */
  meldungen: string[];
  server: McpServer[];
}

/** Die Regeln eines Agenten für einen Server – für die Tabelle auf der Agenten-Seite. */
export interface ServerRegeln {
  schluessel: string;
  name: string;
  tools: McpTool[];
  /** Gilt für jedes Tool ohne eigene Regel, auch für Tools, die später neu dazukommen. */
  standardRegel: ToolRegel;
  /** Eigene Regeln je Tool-Name */
  regeln: Record<string, ToolRegel>;
  /**
   * Regeln für geplante Aufgaben und Workflows. Was hier fehlt, gilt wie im Chat (standardRegel null =
   * „wie im Chat“). Ein im Chat ausgeschaltetes Tool (verbieten) ist auch hier aus.
   */
  hintergrund: { standardRegel: ToolRegel | null; regeln: Record<string, ToolRegel> };
}

// ---------------------------------------------------------------------------------------------
// Agenten (Schritt 4)
// ---------------------------------------------------------------------------------------------

/** Was auf der Agenten-Seite eingestellt wird. */
export interface AgentDaten {
  name: string;
  /** Wofür der Agent da ist – in der Datei `description:`, so zeigt Copilot in Eclipse und VS Code ihn an */
  beschreibung: string;
  /** Systemprompt: wer der Agent ist und wie er arbeiten soll */
  auftrag: string;
  /**
   * Modell, wenn der Agent beauftragt wird: von einem anderen Agenten (Orchestrator, Sprachassistent) oder
   * einem Workflow (E-115). Im Chat mit David gilt die Wahl des Chats. Leeres Modell = automatische Auswahl
   */
  modellWahl: ModellWahl;
  /** Schlüssel der MCP-Server, die der Agent benutzen darf. Die Regeln je Tool stehen in der Datei des Agenten unter regeln:. */
  mcpServer: string[];
  /** Zugeordnete Instructions (Pfad relativ zum Instructions-Ordner) */
  instructions: string[];
  /** Zugeordnete Skills (Ordner relativ zum Instructions-Ordner) */
  skills: string[];
  /** Workflows, die der Agent starten darf (Kennung = Dateiname ohne .workflow.json). Nur mit „Start durch Agent“. */
  workflows: string[];
  /**
   * Agenten, die dieser Agent beauftragen darf – dann ist er ein Orchestrator: Im Chat bekommt er das Tool
   * agent_beauftragen, im Workflow passt er in den Orchestrator-Baustein. Wird er selbst beauftragt, beauftragt
   * er weiter (E-117); nur Agenten, die in der Auftragskette schon über ihm stehen, nicht (keine Kreise).
   * Beim Sprachassistenten: Aufträge aus dem Gespräch (E-118).
   */
  beauftragt: string[];
  /** Höchstzahl der Aufträge: im Chat je Nachricht, als Beauftragter je Auftrag, im Workflow je Ausführung des Bausteins, im Gespräch je Äußerung */
  maxAuftraege: number;
}

/**
 * Ein Agent ist eine Datei <id>.agent.md im Ordner agents/ des Instructions-Ordners (E-145) – im Format von
 * GitHub Copilot (Eclipse, VS Code), dazu Angaben, die nur diese App kennt. Die Regeln je Tool stehen mit darin.
 */
export interface Agent extends AgentDaten {
  /** Der Dateiname ohne .agent.md. "standard" für den Agenten, der beim ersten Start entsteht; er lässt sich nicht löschen */
  id: string;
}

// ---------------------------------------------------------------------------------------------
// Instructions und Skills (Schritt 4, E-30, E-58)
// ---------------------------------------------------------------------------------------------

/** Eine Datei *.instructions.md im Instructions-Ordner */
export interface InstructionInfo {
  /** Pfad relativ zum Instructions-Ordner, mit / getrennt – dient als Kennung */
  pfad: string;
  /** Angaben aus dem Kopf der Datei (Frontmatter), soweit vorhanden */
  beschreibung: string;
  applyTo: string;
  /** Namen der Agenten, denen die Datei zugeordnet ist */
  agenten: string[];
}

/** Ein Skill: ein Ordner mit SKILL.md */
export interface SkillInfo {
  /** Ordner relativ zum Instructions-Ordner – dient als Kennung */
  pfad: string;
  /** Name aus dem Frontmatter, sonst der Ordnername. Unter diesem Namen kennt Copilot den Skill. */
  name: string;
  beschreibung: string;
  /** Weitere Dateien im Skill-Ordner (nur zur Anzeige) */
  dateien: string[];
  agenten: string[];
}

/** Antwort von GET /api/instructions */
export interface InstructionsUebersicht {
  ordner: string;
  /** Gesetzt, wenn der Ordner fehlt oder nicht lesbar ist */
  fehler: string | null;
  instructions: InstructionInfo[];
  skills: SkillInfo[];
}

// ---------------------------------------------------------------------------------------------
// Verbrauch (Schritt 4, V-14 ohne Limit – E-60)
// ---------------------------------------------------------------------------------------------

/** Ein Modellaufruf, wie Copilot ihn im Ereignis assistant.usage meldet. */
export interface ModellAufrufVerbrauch {
  modell: string;
  eingabeTokens: number;
  ausgabeTokens: number;
  /** Aus dem Prompt-Cache gelesene Tokens (in den Eingabe-Tokens enthalten oder nicht – laut SDK getrennt gemeldet) */
  cacheTokens: number;
  /** Kosten in Nano-AI-Units (copilotUsage.totalNanoAiu). Null, wenn Copilot nichts meldet. */
  nanoAiu: number | null;
  /** Kostenfaktor des Modells (cost), falls gemeldet */
  kostenfaktor: number | null;
}

export interface VerbrauchSumme {
  /** Anzahl Modellaufrufe */
  aufrufe: number;
  eingabeTokens: number;
  ausgabeTokens: number;
  cacheTokens: number;
  nanoAiu: number;
  /** Aufrufe ohne Kostenangabe – dann ist nanoAiu nur eine Untergrenze */
  ohneKosten: number;
}

/** Antwort von GET /api/verbrauch */
export interface VerbrauchUebersicht {
  gesamt: VerbrauchSumme;
  jeAgent: ({ name: string } & VerbrauchSumme)[];
  jeModell: ({ name: string } & VerbrauchSumme)[];
  /** Monat als "2026-11" */
  jeMonat: ({ name: string } & VerbrauchSumme)[];
}

/** Antwort von GET /api/status */
export interface StatusAntwort {
  modus: "simulation" | "copilot";
  workspaceOrdner: string;
}

// ---------------------------------------------------------------------------------------------
// ADT (Phase 3): ABAP entwickeln über den ADT-MCP. Anmeldung ausschließlich per SSO (E-63).
// ---------------------------------------------------------------------------------------------

/** Was David in der App für den ADT-MCP einstellt. Benutzer und Passwort gibt es bewusst nicht. */
export interface AdtKonfiguration {
  /** "simulation": eingebautes Übungssystem ohne SAP (Privatrechner). "sap": echtes System. */
  gegenstelle: "simulation" | "sap";
  /** Adresse, die Edge für die SSO-Anmeldung öffnet. ADT benutzt davon Protokoll, Host und Port. */
  url: string;
  mandant: string;
  sprache: string;
  /** Nur hier darf der Agent anlegen, speichern und aktivieren (E-28, V-11). Start: $TMP */
  pakete: string[];
  /** Woran die Anmeldung erkannt wird. * am Ende = beliebige Fortsetzung, z. B. SAP_SESSIONID_* */
  cookieNamen: string[];
  /** Leer = an den üblichen Stellen suchen */
  edgePfad: string;
  /** Erst unsichtbar anmelden (Zertifikat automatisch), nur wenn das nicht klappt, Edge zeigen */
  hintergrund: boolean;
  /** Aussteller (CN) des Zertifikats, das automatisch gewählt wird. Leer = das erste passende. */
  zertifikatAussteller: string;
  /** ATC-Prüfvariante. Leer = Standardvariante des Systems */
  atcVariante: string;
}

/** Stand der SSO-Anmeldung, wie die App ihn hält (das Cookie selbst verlässt die App nur zum ADT-MCP). */
export interface AdtAnmeldung {
  zustand: "abgemeldet" | "laeuft" | "angemeldet" | "fehler";
  text: string;
  /** Seit wann angemeldet (ISO) */
  seit: string | null;
}

/** Antwort von GET /api/adt */
export interface AdtUebersicht {
  konfiguration: AdtKonfiguration;
  anmeldung: AdtAnmeldung;
}

/** Was der ADT-MCP von der App bekommt (GET /api/adt/intern/konfiguration) */
export interface AdtLaufzeitKonfiguration extends AdtKonfiguration {
  /** Hier checkt der ADT-MCP Quelltexte aus (Unterordner abap/) */
  workspaceOrdner: string;
  /** Zustand des Übungssystems (nur gegenstelle "simulation") */
  simulationsDatei: string;
}

/**
 * Ein Änderungssatz des ADT-MCP: was ein Speichern (oder Anlegen) im System geändert hat. Liegt im
 * Workspace unter abap/.adt/aenderungen/<id>.json. Die App zeigt daraus den Vergleich nebeneinander
 * und macht die Änderung auf Wunsch rückgängig (E-31).
 */
export interface AdtAenderung {
  /** z. B. 20261127-143205-a1b2 */
  id: string;
  zeit: string;
  /** gespeichert: Rückgängig schreibt den alten Stand zurück. angelegt: Rückgängig löscht das Objekt. */
  art: "gespeichert" | "angelegt";
  objekt: { name: string; art: string; paket: string };
  /** Je geändertem Quelltext-Teil (bei Klassen z. B. Hauptteil und Testklassen) */
  teile: { teil: string; beschreibung: string; datei: string; vorher: string; nachher: string }[];
  /** Gesetzt, sobald die Änderung zurückgenommen ist */
  zurueckgenommen?: { zeit: string; text: string };
  /** Gesetzt, sobald David sie behalten hat (Keep: gespeichert und aktiviert) */
  behalten?: { zeit: string; text: string };
}

/**
 * Ein Objekt, dessen Dateien im Arbeitsordner vom zuletzt gespeicherten Stand abweichen – der Agent hat
 * geändert, aber (noch) nicht gespeichert. Keep speichert und aktiviert, Undo verwirft die Dateien.
 */
export interface AdtEntwurf {
  name: string;
  /** Nur im Chat eines Orchestrators: der Entwurf liegt im Arbeitsordner dieses beauftragten Agenten */
  aufgabeId?: string;
  art: string;
  /** Geänderte Dateien, relativ zum Arbeitsordner */
  dateien: string[];
}

/** Vergleich eines Entwurfs: je geändertem Teil der Stand im System und der im Arbeitsordner */
export interface AdtEntwurfsVergleich {
  name: string;
  teile: { teil: string; beschreibung: string; datei: string; vorher: string; nachher: string }[];
}

// ---------------------------------------------------------------------------------------------
// Outlook: E-Mails, Kalender, Aufgaben über das klassische Outlook (COM), eingebaut wie ADT (E-149).
// ---------------------------------------------------------------------------------------------

/** Was David in der App für den Outlook-MCP einstellt (Seite MCP-Server → Outlook) */
export interface OutlookKonfiguration {
  /** "simulation": Übungspostfach ohne Outlook (Privatrechner). "outlook": das klassische Outlook über COM. */
  gegenstelle: "simulation" | "outlook";
}

/** Antwort von GET /api/outlook */
export interface OutlookUebersicht {
  konfiguration: OutlookKonfiguration;
  /** Läuft die App unter Windows? Nur dort gibt es COM. */
  windows: boolean;
}

/** Was der Outlook-MCP von der App bekommt (GET /api/outlook/intern/konfiguration) */
export interface OutlookLaufzeitKonfiguration extends OutlookKonfiguration {
  /** Arbeitsordner, falls der Server ohne --workspace startet */
  workspaceOrdner: string;
  /** Zustand des Übungspostfachs (nur gegenstelle "simulation") */
  simulationsDatei: string;
}

/** Eine Frage im Fragedialog des Chats. Ohne Optionen gibt es nur die freie Antwort. */
export interface DialogFrage {
  frage: string;
  /** Vorschläge zum Anklicken (2–6); eine eigene Antwort geht immer */
  optionen?: string[];
  /** Mehrere Optionen wählbar */
  mehrfach?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Workflows (fünf Bausteine): Die Typen stehen in workflow/typen.ts. Hier nur die, die auch andere
// Bereiche der App benutzen (Agenten-Seite, Chat-Karte).
// ---------------------------------------------------------------------------------------------

export type { LaufMitSchritten, LaufStatus, WorkflowDefinition, WorkflowInfo, WorkflowLauf } from "./workflow/typen.ts";

// ---------------------------------------------------------------------------------------------
// Sprechen im Chat (E-112): Der Sprachassistent ist die schnelle Gesprächsschicht eines Chats. Er redet
// selbst, gibt Arbeit an den Agenten des Chats weiter und sagt an, was der getan hat oder braucht.
// Erkennung und Stimme laufen lokal (sherpa-onnx), das Sprachmodell über die Agenten-Laufzeit.
// ---------------------------------------------------------------------------------------------

/** Ein Modell für Erkennung oder Stimme – und wie weit es ist */
export interface SprachModellStand {
  name: "erkennung" | "stimme" | "sprachende";
  titel: string;
  /** Größe des Downloads in MB, zur Anzeige */
  groesseMb: number;
  zustand: "vorhanden" | "fehlt" | "laedt" | "entpackt" | "fehler";
  /** Beim Laden: wie viel schon da ist */
  geladenMb: number;
  fehler: string | null;
  /** Woher es kommt – für den Fall, dass David es von Hand holen muss */
  adresse: string;
  /** Wo es liegen muss */
  ordner: string;
}

/** Antwort von GET /api/sprache */
export interface SprachStatus {
  modelle: SprachModellStand[];
  /** Alle Modelle da und die Bibliothek ließ sich laden (oder ist noch nicht versucht) */
  bereit: boolean;
  /** Fehler beim Laden der Bibliothek oder der Modelle in den Speicher */
  fehler: string | null;
  modellOrdner: string;
  /** Der mitgelieferte Voice Agent */
  agent: Agent;
}

/** Ein festes Werkzeug des Sprachassistenten (E-112) – so steht es auf der Agenten-Seite */
export interface SprachWerkzeugInfo {
  name: string;
  beschreibung: string;
  /** JSON-Schema der Argumente */
  parameter: Record<string, unknown>;
}

/** Was beim Sprachassistenten fest dazugehört und auf der Agenten-Seite zu sehen ist */
export interface SprachAgentInfo {
  werkzeuge: SprachWerkzeugInfo[];
  /** Diese Regeln hängt die App immer an seinen Auftrag an („{agent}“ = Name des Agenten im Chat) */
  regeln: string;
  /** Was er mit der ersten Äußerung zusätzlich bekommt */
  ersteAeusserung: string;
  /** Wann die App ihm von sich aus etwas meldet */
  meldungen: string[];
}

/** Wie weit eine Runde im Gespräch ist. „spricht“ kennt nur der Browser (er spielt ab). */
export type GespraechsZustand = "hoert" | "erkennt" | "denkt";

/** Live-Ereignisse eines Gesprächs (Server-Sent Events) */
export type SprachEreignis =
  | { art: "zustand"; zustand: GespraechsZustand }
  /** Die VAD hört Sprache – zum Unterbrechen der Wiedergabe */
  | { art: "nutzer_spricht" }
  /** Erkannter Text; leer = nichts verstanden (Geräusch) */
  | { art: "erkannt"; runde: number; text: string; dauerMs: number }
  | { art: "antwort_teil"; runde: number; textTeil: string }
  /** Die Antwort ist fertig und alle Sätze sind als Audio verschickt */
  | { art: "antwort_fertig"; runde: number; text: string }
  /** Ein gesprochener Satz als WAV (Base64) */
  | { art: "audio"; runde: number; nr: number; text: string; wav: string }
  /** Messwerte der Runde: ab Ende des Sprechens bis zum ersten Text bzw. ersten Ton */
  | { art: "zeiten"; runde: number; ersterTextMs: number | null; ersterTonMs: number | null }
  /** Die Runde wurde abgebrochen (neue Äußerung oder Knopf) – ihre Audios verwerfen */
  | { art: "unterbrochen"; runde: number }
  | { art: "modell"; modell: string }
  /** Ein Werkzeug des Sprachassistenten wurde aufgerufen; `ende` kommt mit dem Ergebnis nach */
  | { art: "werkzeug"; runde: number; aufrufId: string; name: string; argumente: unknown; ende?: { erfolgreich: boolean; ergebnis: string } }
  /** Die App hat dem Sprachassistenten etwas mitgeschickt, das David nicht gesagt hat (z. B. den Stand des Chats) */
  | { art: "mitgeschickt"; runde: number; titel: string; text: string }
  /** Die App meldet dem Sprachassistenten etwas aus dem Chat (Agent fertig, Freigabe nötig) – er sagt es an.
   *  `text`: kurze Zeile, `details`: was wörtlich an das Modell ging */
  | { art: "app_meldung"; runde: number; text: string; details: string }
  | { art: "fehler"; meldung: string };
