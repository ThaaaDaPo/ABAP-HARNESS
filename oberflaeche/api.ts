// Alle Aufrufe an den Server an einer Stelle.
import type { AblaufAbbruch, ChatAblauf } from "../gemeinsam/ablauf.ts";
import type {
  AdtAenderung,
  AdtEntwurf,
  AdtEntwurfsVergleich,
  AdtKonfiguration,
  AdtUebersicht,
  Agent,
  AgentDaten,
  Aufgabe,
  AufgabeMitVerlauf,
  HochgeladeneDatei,
  InstructionsUebersicht,
  McpUebersicht,
  ModellInfo,
  ModellWahl,
  OutlookKonfiguration,
  OutlookUebersicht,
  PostfachEintrag,
  ServerRegeln,
  Umgebung,
  SprachAgentInfo,
  SprachStatus,
  StatusAntwort,
  ToolRegel,
  VerbrauchSumme,
  VerbrauchUebersicht,
  DateiStand,
  DateiVergleich,
} from "../gemeinsam/typen.ts";
import type {
  BuilderUmgebung,
  LaufMitSchritten,
  WorkflowDefinition,
  WorkflowInfo,
  WorkflowLauf,
} from "../gemeinsam/workflow/typen.ts";

import type { Projekt, ProjektAnsicht, ProjektDaten } from "../gemeinsam/projekt.ts";
import type { FertigerLauf, GeplanteAufgabe, GeplanteAufgabeDaten, GeplanterLauf } from "../gemeinsam/geplant.ts";

async function anfrage<T>(pfad: string, optionen: RequestInit = {}): Promise<T> {
  const antwort = await fetch(`/api${pfad}`, {
    ...optionen,
    headers: { "Content-Type": "application/json", ...optionen.headers },
  });
  const inhalt = await antwort.json().catch(() => ({}));
  if (!antwort.ok) throw new Error(inhalt.meldung ?? `Fehler ${antwort.status}`);
  return inhalt as T;
}

export const holeStatus = () => anfrage<StatusAntwort>("/status");

export const holeAufgaben = () => anfrage<Aufgabe[]>("/aufgaben");

/** Mit projektId: Chat im Projekt */
export const legeAufgabeAn = (agentId?: string, projektId?: string) =>
  anfrage<Aufgabe>("/aufgaben", { method: "POST", body: JSON.stringify({ agentId, projektId }) });

export const holeAufgabe = (id: string) => anfrage<AufgabeMitVerlauf>(`/aufgaben/${id}`);

export const holePostfachDerAufgabe = (id: string) => anfrage<PostfachEintrag[]>(`/aufgaben/${id}/postfach`);

export const loescheAufgabe = (id: string) => anfrage(`/aufgaben/${id}`, { method: "DELETE" });

export const holeModelle = () => anfrage<ModellInfo[]>("/modelle");

export const setzeModellWahl = (id: string, wahl: ModellWahl) =>
  anfrage<Aufgabe>(`/aufgaben/${id}/modell`, { method: "PUT", body: JSON.stringify(wahl) });

export const setzeAgentDesChats = (id: string, agentId: string) =>
  anfrage<Aufgabe>(`/aufgaben/${id}/agent`, { method: "PUT", body: JSON.stringify({ agentId }) });

export const holeVerbrauchDesChats = (id: string) => anfrage<VerbrauchSumme>(`/aufgaben/${id}/verbrauch`);

export const sendeNachricht = (id: string, text: string, dateien: HochgeladeneDatei[] = []) =>
  anfrage(`/aufgaben/${id}/nachrichten`, { method: "POST", body: JSON.stringify({ text, dateien }) });
/** Adresse zum Herunterladen einer angehängten Datei (pfad relativ zum Arbeitsordner) */
export const dateiAdresse = (aufgabeId: string, pfad: string) => `/api/aufgaben/${aufgabeId}/datei?pfad=${encodeURIComponent(pfad)}`;

/** Eine Datei aus dem Arbeitsordner (bereitgestellt oder vom Agenten geändert) */
export const arbeitsdateiAdresse = (aufgabeId: string, pfad: string) => `/api/aufgaben/${aufgabeId}/arbeitsdatei?pfad=${encodeURIComponent(pfad)}`;

export const holeDateiStaende = (aufgabeId: string) => anfrage<DateiStand[]>(`/aufgaben/${aufgabeId}/dateistaende`);

export const holeDateiVergleich = (aufgabeId: string, pfad: string) =>
  anfrage<DateiVergleich>(`/aufgaben/${aufgabeId}/dateivergleich?pfad=${encodeURIComponent(pfad)}`);

export const brecheAb = (id: string) => anfrage(`/aufgaben/${id}/abbrechen`, { method: "POST" });

/** Adresse für die Live-Ereignisse einer Aufgabe */
export const liveAdresse = (id: string) => `/api/aufgaben/${id}/live`;

// MCP-Server: eingetragen in mcp.json. Jede Änderung liefert den vollständigen, aktuellen Stand zurück.

export const holeMcpUebersicht = () => anfrage<McpUebersicht>("/mcp");

/** Speichert den Text aus dem Editor als mcp.json – nur, wenn alles stimmt (sonst Fehler mit den Meldungen). */
export const speichereMcpDatei = (text: string) => anfrage<McpUebersicht>("/mcp/datei", { method: "PUT", body: JSON.stringify({ text }) });

export const leseMcpDateiNeu = () => anfrage<McpUebersicht>("/mcp/neu-einlesen", { method: "POST" });

export const leseMcpTools = (schluessel: string) => anfrage<McpUebersicht>(`/mcp/${schluessel}/tools-lesen`, { method: "POST" });

// ADT-MCP: Konfiguration und SSO-Anmeldung

export const holeAdt = () => anfrage<AdtUebersicht>("/adt");

export const speichereAdt = (konfiguration: AdtKonfiguration) =>
  anfrage<AdtUebersicht>("/adt", { method: "PUT", body: JSON.stringify(konfiguration) });

/** Öffnet Edge und wartet, bis die SSO-Anmeldung da ist (bis 3 Minuten) */
export const adtAnmelden = () => anfrage<AdtUebersicht>("/adt/anmelden", { method: "POST" });

export const adtAbmelden = () => anfrage<AdtUebersicht>("/adt/abmelden", { method: "POST" });

export const adtVerbindungTesten = () => anfrage<{ text: string; uebersicht: AdtUebersicht }>("/adt/verbindung-testen", { method: "POST" });

// Outlook-MCP: Übungspostfach oder Outlook über COM

export const holeOutlook = () => anfrage<OutlookUebersicht>("/outlook");

export const speichereOutlook = (konfiguration: OutlookKonfiguration) =>
  anfrage<OutlookUebersicht>("/outlook", { method: "PUT", body: JSON.stringify(konfiguration) });

export const outlookVerbindungTesten = () => anfrage<{ text: string }>("/outlook/verbindung-testen", { method: "POST" });

/** Änderungssatz des ADT-MCP für den Vergleich im Chat */
export const holeAenderung = (id: string) => anfrage<AdtAenderung>(`/adt/aenderungen/${id}`);

export const nimmAenderungZurueck = (id: string, aufgabeId: string) =>
  anfrage<AdtAenderung>(`/adt/aenderungen/${id}/zuruecknehmen`, { method: "POST", body: JSON.stringify({ aufgabeId }) });

/** Keep: Änderungen an einem Objekt behalten – speichern, falls nötig, und aktivieren */
export const behalteAenderungen = (aufgabeId: string, objekt: string, ids: string[], quelle?: string) =>
  anfrage<{ text: string }>("/adt/behalten", { method: "POST", body: JSON.stringify({ aufgabeId, objekt, ids, quelle }) });

/** Objekte mit ungespeicherten Änderungen im Arbeitsordner des Chats (nur lokal) */
export const holeEntwuerfe = (aufgabeId: string) => anfrage<AdtEntwurf[]>(`/adt/entwuerfe?aufgabe=${encodeURIComponent(aufgabeId)}`);

/** `quelle`: Entwurf eines beauftragten Agenten im Chat seines Orchestrators (AdtEntwurf.aufgabeId) */
export const holeEntwurfsVergleich = (aufgabeId: string, objekt: string, quelle?: string) =>
  anfrage<AdtEntwurfsVergleich>(
    `/adt/entwuerfe/vergleich?aufgabe=${encodeURIComponent(aufgabeId)}&objekt=${encodeURIComponent(objekt)}${quelle ? `&quelle=${encodeURIComponent(quelle)}` : ""}`,
  );

export const verwirfEntwurf = (aufgabeId: string, objekt: string, quelle?: string) =>
  anfrage<{ text: string }>("/adt/entwuerfe/verwerfen", { method: "POST", body: JSON.stringify({ aufgabeId, objekt, quelle }) });

// Agenten (Dateien *.agent.md, E-145) und ihre Regeln je Tool

export const holeAgenten = () => anfrage<Agent[]>("/agenten");

/** Aus dem Namen entsteht der Dateiname (ABAP-Entwickler → abap-entwickler.agent.md) */
export const legeAgentAn = (name: string) => anfrage<Agent>("/agenten", { method: "POST", body: JSON.stringify({ name }) });

/** Markdown-Modus: die Datei als Text */
export const holeAgentDatei = (id: string) => anfrage<{ text: string }>(`/agenten/${id}/datei`);
export const speichereAgentDatei = (id: string, text: string) => anfrage<Agent>(`/agenten/${id}/datei`, { method: "PUT", body: JSON.stringify({ text }) });

export const agentExportAdresse = (id: string) => `/api/agenten/${id}/export`;
/** verworfen: was die App nicht kennt und nicht übernommen hat, z. B. "tools: edit" */
export type AgentImportErgebnis = { art: "importiert"; id: string; verworfen: string[] } | { art: "konflikt"; meldung: string };
export const importiereAgent = (datei: { pfad: string; base64: string }, optionen: { ersetzen?: boolean; name?: string } = {}) =>
  anfrage<AgentImportErgebnis>("/agenten/import", { method: "POST", body: JSON.stringify({ datei, ...optionen }) });

export const speichereAgent = (id: string, daten: AgentDaten) => anfrage<Agent>(`/agenten/${id}`, { method: "PUT", body: JSON.stringify(daten) });

export const kopiereAgent = (id: string) => anfrage<Agent>(`/agenten/${id}/kopieren`, { method: "POST" });

export const loescheAgent = (id: string) => anfrage(`/agenten/${id}`, { method: "DELETE" });

export const holeRegelnDesAgenten = (id: string) => anfrage<ServerRegeln[]>(`/agenten/${id}/regeln`);

/**
 * tool "*" = Standardregel des Servers; regel "standard" = eigene Regel des Tools entfernen (bei der
 * Standardregel des Hintergrunds: wie im Chat). umgebung "hintergrund" = geplante Aufgaben und Workflows.
 */
export const setzeToolRegel = (agentId: string, server: string, tool: string, regel: ToolRegel | "standard", umgebung: Umgebung = "chat") =>
  anfrage<ServerRegeln[]>(`/agenten/${agentId}/regeln/${server}/${encodeURIComponent(tool)}`, {
    method: "PUT",
    body: JSON.stringify({ regel, umgebung }),
  });

// Instructions und Skills

export const holeInstructions = () => anfrage<InstructionsUebersicht>("/instructions");

export const holeInstructionDatei = (pfad: string) =>
  anfrage<{ pfad: string; inhalt: string }>(`/instructions/datei?pfad=${encodeURIComponent(pfad)}`);

export const speichereInstructionDatei = (pfad: string, inhalt: string) =>
  anfrage<InstructionsUebersicht>("/instructions/datei", { method: "PUT", body: JSON.stringify({ pfad, inhalt }) });

export const legeInstructionAn = (art: "instruction" | "skill", name: string) =>
  anfrage<{ pfad: string; uebersicht: InstructionsUebersicht }>("/instructions/neu", { method: "POST", body: JSON.stringify({ art, name }) });
/** pfad: bei Instructions die Datei, bei Skills der Ordner */
export const benenneInstructionUm = (art: "instruction" | "skill", pfad: string, name: string) =>
  anfrage<{ pfad: string; uebersicht: InstructionsUebersicht }>("/instructions/umbenennen", { method: "POST", body: JSON.stringify({ art, pfad, name }) });
export const loescheInstruction = (art: "instruction" | "skill", pfad: string) =>
  anfrage<InstructionsUebersicht>("/instructions/loeschen", { method: "POST", body: JSON.stringify({ art, pfad }) });

// Dateien im Skill (skill = Ordner wie in der Übersicht, datei = Pfad im Skill)
export const holeSkillDatei = (skill: string, datei: string) =>
  anfrage<{ datei: string; groesse: number; text: string | null }>(
    `/instructions/skill/datei?skill=${encodeURIComponent(skill)}&datei=${encodeURIComponent(datei)}`,
  );
export const skillDateiAdresse = (skill: string, datei: string) =>
  `/api/instructions/skill/datei/herunterladen?skill=${encodeURIComponent(skill)}&datei=${encodeURIComponent(datei)}`;
/** neu: nur anlegen – gibt es die Datei schon, kommt ein Fehler */
export const speichereSkillDatei = (skill: string, datei: string, inhalt: string, neu = false) =>
  anfrage<InstructionsUebersicht>("/instructions/skill/datei", { method: "PUT", body: JSON.stringify({ skill, datei, inhalt, neu }) });
export const ladeSkillDateienHoch = (skill: string, ordner: string, dateien: HochgeladeneDatei[], ersetzen = false) =>
  anfrage<InstructionsUebersicht>("/instructions/skill/hochladen", { method: "POST", body: JSON.stringify({ skill, ordner, dateien, ersetzen }) });
export const legeSkillOrdnerAn = (skill: string, ordner: string) =>
  anfrage<InstructionsUebersicht>("/instructions/skill/ordner", { method: "POST", body: JSON.stringify({ skill, ordner }) });
export const benenneSkillDateiUm = (skill: string, alt: string, neu: string) =>
  anfrage<{ datei: string; uebersicht: InstructionsUebersicht }>("/instructions/skill/umbenennen", { method: "POST", body: JSON.stringify({ skill, alt, neu }) });
export const loescheSkillDatei = (skill: string, datei: string) =>
  anfrage<InstructionsUebersicht>("/instructions/skill/loeschen", { method: "POST", body: JSON.stringify({ skill, datei }) });

// Import und Export
export const exportAdresse = (art: "instruction" | "skill", pfad: string) => `/api/instructions/export?art=${art}&pfad=${encodeURIComponent(pfad)}`;
export type ImportErgebnis = { art: "importiert"; was: "instruction" | "skill"; pfad: string } | { art: "konflikt"; meldung: string };
/** dateien: eine .md, ein .zip/.skill oder alle Dateien eines Ordners (pfad relativ, z. B. "review/SKILL.md") */
export const importiere = (dateien: { pfad: string; base64: string }[], optionen: { ersetzen?: boolean; name?: string } = {}) =>
  anfrage<{ ergebnis: ImportErgebnis; uebersicht: InstructionsUebersicht }>("/instructions/import", {
    method: "POST",
    body: JSON.stringify({ dateien, ...optionen }),
  });

// Verbrauch

export const holeVerbrauch = () => anfrage<VerbrauchUebersicht>("/verbrauch");

// Postfach. Jede Aktion liefert die vollständige, aktuelle Liste zurück.

export const holePostfach = () => anfrage<PostfachEintrag[]>("/postfach");

export const holeAnzahlOffen = () => anfrage<{ anzahl: number }>("/postfach/anzahl-offen");

export const freigeben = (nr: number) => anfrage<PostfachEintrag[]>(`/postfach/${nr}/freigeben`, { method: "POST" });

export const verwerfen = (nr: number) => anfrage<PostfachEintrag[]>(`/postfach/${nr}/verwerfen`, { method: "POST" });

export const zurKenntnis = (nr: number) => anfrage<PostfachEintrag[]>(`/postfach/${nr}/zur-kenntnis`, { method: "POST" });

export const alleMeldungenGelesen = () => anfrage<PostfachEintrag[]>("/postfach/meldungen/gelesen", { method: "POST" });

/** „Fertig“ im Postfach: beendete Läufe geplanter Aufgaben */
export const holeFertigeLaeufe = () => anfrage<FertigerLauf[]>("/geplant/fertig");

/** Ohne Id: alle beendeten Läufe */
export const markiereLaufGesehen = (aufgabeId?: string) =>
  anfrage(aufgabeId ? `/geplant/laeufe/${aufgabeId}/gesehen` : "/geplant/laeufe/gesehen", { method: "POST" });

export const antworten = (nr: number, text: string) =>
  anfrage<PostfachEintrag[]>(`/postfach/${nr}/antworten`, { method: "POST", body: JSON.stringify({ text }) });

// Workflows und Läufe

export const holeWorkflows = () => anfrage<{ ordner: string; workflows: WorkflowInfo[] }>("/workflows");

export const holeBuilderUmgebung = () => anfrage<BuilderUmgebung>("/workflows/umgebung");

export const legeWorkflowAn = (name: string, kopieVon?: string) =>
  anfrage<{ id: string }>("/workflows", { method: "POST", body: JSON.stringify({ name, kopieVon }) });

export const speichereWorkflow = (id: string, definition: unknown) =>
  anfrage<WorkflowDefinition>(`/workflows/${id}`, { method: "PUT", body: JSON.stringify(definition) });

export const loescheWorkflow = (id: string) => anfrage(`/workflows/${id}`, { method: "DELETE" });

export const starteWorkflow = (id: string, eingaben: Record<string, unknown>, probelauf = false) =>
  anfrage<WorkflowLauf>(`/workflows/${id}/starten`, { method: "POST", body: JSON.stringify({ eingaben, probelauf }) });

export const holeLaeufeDesWorkflows = (id: string) => anfrage<WorkflowLauf[]>(`/workflows/${id}/laeufe`);

export const holeAlleLaeufe = () => anfrage<WorkflowLauf[]>("/workflow-laeufe");

export const holeLauf = (nr: number) => anfrage<LaufMitSchritten>(`/workflow-laeufe/${nr}`);

/** Aufträge eines Orchestrators im Chat als Ablauf-Baum (V-36) */
export const holeChatAblauf = (id: string) => anfrage<ChatAblauf>(`/aufgaben/${id}/ablauf`);

/** Den Knopf „Abbrechen“ eines Knotens im Ablauf-Baum ausführen (V-37) */
export function brecheAblaufAb(abbruch: AblaufAbbruch): Promise<unknown> {
  switch (abbruch.art) {
    case "schritt":
      return anfrage(`/workflow-laeufe/${abbruch.laufNr}/schritte/abbrechen`, { method: "POST", body: JSON.stringify({ schluessel: abbruch.schluessel }) });
    case "aufgabe":
      return brecheAb(abbruch.aufgabeId);
    case "lauf":
      return brecheLaufAb(abbruch.laufNr);
  }
}

/** Laufende Läufe anhalten; unterbrochene oder fehlgeschlagene endgültig beenden */
export const brecheLaufAb = (nr: number) => anfrage(`/workflow-laeufe/${nr}/abbrechen`, { method: "POST" });

export const setzeLaufFort = (nr: number) => anfrage<WorkflowLauf>(`/workflow-laeufe/${nr}/fortsetzen`, { method: "POST" });

/** Fehlgeschlagene Elemente eines Stapels neu ausführen (und alles dahinter) */
export const wiederholeFehlgeschlagene = (nr: number) => anfrage<WorkflowLauf>(`/workflow-laeufe/${nr}/wiederholen`, { method: "POST" });

/** Läufe, die auf dich warten oder unterbrochen sind (Zähler in der Navigation) */
export const holeAnzahlOffeneLaeufe = () => anfrage<{ anzahl: number }>("/workflow-laeufe/anzahl-offen");

/** Adresse zum Herunterladen einer Datei aus dem Ergebnis (Output „Datei“) */
export const ergebnisDateiAdresse = (nr: number, abschnitt: number) => `/api/workflow-laeufe/${nr}/dateien/${abschnitt}`;

/** Live-Hinweise: Aufgaben oder Postfach haben sich geändert */
export const uebersichtAdresse = "/api/uebersicht/live";

// Sprechen im Chat (Voice Agent): Modelle, Gespräche, Mikrofon
export const holeSprachStatus = () => anfrage<SprachStatus>("/sprache");

export const ladeSprachModelle = () => anfrage<SprachStatus>("/sprache/modelle/laden", { method: "POST" });

export const starteGespraech = (aufgabeId: string) =>
  anfrage<{ id: string; modellGesetzt: string | null }>("/sprache/gespraeche", { method: "POST", body: JSON.stringify({ aufgabeId }) });

/** Was der Sprachassistent fest dazubekommt – Werkzeuge, Regeln, Meldungen */
export const holeSprachAgentInfo = () => anfrage<SprachAgentInfo>("/sprache/agent");

export const gespraechLiveAdresse = (id: string) => `/api/sprache/gespraeche/${id}/live`;

export const sendeGespraechsText = (id: string, text: string) =>
  anfrage(`/sprache/gespraeche/${id}/text`, { method: "POST", body: JSON.stringify({ text }) });

export const unterbrecheGespraech = (id: string) => anfrage(`/sprache/gespraeche/${id}/unterbrechen`, { method: "POST" });

export const schalteGespraechStumm = (id: string) => anfrage(`/sprache/gespraeche/${id}/stumm`, { method: "POST" });

export const setzeSprechTempo = (id: string, tempo: number) =>
  anfrage(`/sprache/gespraeche/${id}/tempo`, { method: "PUT", body: JSON.stringify({ tempo }) });

export const beendeGespraech = (id: string) => anfrage(`/sprache/gespraeche/${id}`, { method: "DELETE" });

/** Mikrofon-Audio als rohe Float32-Werte (16 kHz) */
export async function sendeAudio(id: string, samples: Float32Array): Promise<void> {
  const antwort = await fetch(`/api/sprache/gespraeche/${id}/audio`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: samples.slice().buffer,
  });
  if (!antwort.ok) throw new Error((await antwort.json().catch(() => ({}))).meldung ?? `Fehler ${antwort.status}`);
}

// Projekte

export const holeProjekte = () => anfrage<Projekt[]>("/projekte");

export const legeProjektAn = (daten: ProjektDaten) => anfrage<Projekt>("/projekte", { method: "POST", body: JSON.stringify(daten) });

export const holeProjekt = (id: string) => anfrage<ProjektAnsicht>(`/projekte/${id}`);

export const aendereProjekt = (id: string, daten: ProjektDaten) => anfrage<Projekt>(`/projekte/${id}`, { method: "PUT", body: JSON.stringify(daten) });

export const loescheProjekt = (id: string) => anfrage(`/projekte/${id}`, { method: "DELETE" });


export const holeProjektDatei = (id: string, pfad: string) => anfrage<{ text: string }>(`/projekte/${id}/datei?pfad=${encodeURIComponent(pfad)}`);

export const projektDateiAdresse = (id: string, pfad: string) => `/api/projekte/${id}/datei/herunterladen?pfad=${encodeURIComponent(pfad)}`;

export const speichereProjektDatei = (id: string, pfad: string, inhalt: string) =>
  anfrage(`/projekte/${id}/datei`, { method: "PUT", body: JSON.stringify({ pfad, inhalt }) });

export const loescheProjektDatei = (id: string, pfad: string) => anfrage(`/projekte/${id}/datei?pfad=${encodeURIComponent(pfad)}`, { method: "DELETE" });

export const ladeQuellenHoch = (id: string, dateien: HochgeladeneDatei[]) =>
  anfrage(`/projekte/${id}/quellen`, { method: "POST", body: JSON.stringify({ dateien }) });

// Geplante Aufgaben. Ein Lauf ist eine Aufgabe: Verlauf, Nachrichten, Abbrechen wie beim Chat.

export const holeGeplante = () => anfrage<GeplanteAufgabe[]>("/geplant");

export const legeGeplanteAn = (daten: GeplanteAufgabeDaten) => anfrage<GeplanteAufgabe>("/geplant", { method: "POST", body: JSON.stringify(daten) });

export const aendereGeplante = (id: string, daten: GeplanteAufgabeDaten) =>
  anfrage<GeplanteAufgabe>(`/geplant/${id}`, { method: "PUT", body: JSON.stringify(daten) });

export const setzeGeplanteAktiv = (id: string, aktiv: boolean) =>
  anfrage<GeplanteAufgabe>(`/geplant/${id}/aktiv`, { method: "PUT", body: JSON.stringify({ aktiv }) });

export const loescheGeplante = (id: string) => anfrage(`/geplant/${id}`, { method: "DELETE" });

/** „Jetzt ausführen“ – liefert die Aufgabe des neuen Laufs */
export const fuehreGeplanteAus = (id: string) => anfrage<{ aufgabeId: string }>(`/geplant/${id}/ausfuehren`, { method: "POST" });

export const holeGeplanteLaeufe = (id: string, anzahl?: number) => anfrage<GeplanterLauf[]>(`/geplant/${id}/laeufe${anzahl ? `?anzahl=${anzahl}` : ""}`);

/** Die Läufe der Aufgabe sind angesehen – die beendeten zählen nicht mehr als neu */
export const markiereGeplanteGesehen = (id: string) => anfrage(`/geplant/${id}/gesehen`, { method: "POST" });

/** Beendete Läufe aller geplanten Aufgaben, die noch nicht angesehen sind (Zähler in der Navigation) */
export const holeAnzahlNeueGeplante = () => anfrage<{ anzahl: number }>("/geplant/anzahl-neu");

export const loescheGeplantenLauf = (aufgabeId: string) => anfrage(`/geplant/laeufe/${aufgabeId}`, { method: "DELETE" });
