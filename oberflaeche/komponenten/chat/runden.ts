// Macht aus den Ereignissen eines Chats „Runden“ (E-107): Jede Nachricht von David beginnt eine Runde.
// Darin steht getrennt, was der Agent auf dem Weg getan hat (Prozess: Denken, Tool-Aufrufe, Freigaben,
// Rückfragen, Zwischentexte, Aufträge) und was das Ergebnis ist (Ausgabe: seine letzte Antwort).
// Dazu die Änderungen am ABAP-Code und die bereitgestellten Dateien, die unter der Ausgabe stehen, und
// Angaben wie Modell und Verbrauch.
import { findeAenderungsId } from "../../../gemeinsam/aenderungs-hinweis.ts";
import type { AngehaengteDatei, BereitgestellteDatei, Ereignis, PostfachArt, VerbrauchSumme } from "../../../gemeinsam/typen.ts";
import type { AuftragsDaten } from "../ablauf/AuftragsBaum.tsx";

/** Ein Ereignis, wie die Oberfläche es kennt: gespeichert mit Zeitpunkt, live bekommt es den Empfangszeitpunkt */
export type AnzeigeEreignis = Ereignis & { zeitpunkt?: string };

/** Ein Tool-Aufruf mit Ergebnis, sobald es da ist */
export interface ToolAufrufDaten {
  aufrufId: string;
  toolName: string;
  argumente: unknown;
  /** Fehlt, solange das Tool noch läuft */
  ende?: { erfolgreich: boolean; ergebnis: string };
}

export type ProzessSchritt =
  | { art: "gedanke"; text: string }
  | { art: "tool"; aufruf: ToolAufrufDaten }
  /** Vorschlag (Freigabe) oder Rückfrage aus dem Postfach. `ausfuehrung`: der zugehörige Tool-Aufruf */
  | { art: "postfach"; nr: number; eintragsArt: PostfachArt; ausfuehrung?: ToolAufrufDaten }
  /** Text des Agenten auf dem Weg zum Ergebnis */
  | { art: "zwischentext"; text: string }
  | { art: "hinweis"; text: string; details?: string; ton: "ok" | "warnung" | "fehler" | "leise" }
  | { art: "auftraege"; liste: AuftragsDaten[] }
  | { art: "workflow"; laufNr: number; workflowName: string };

export interface Runde {
  /** Stabil für React: Nummer der Runde */
  schluessel: number;
  /** Davids Nachricht; null bei Verläufen, die ohne Nachricht beginnen */
  nutzer: { text: string; dateien?: AngehaengteDatei[]; quelle?: "sprache" } | null;
  /** Was die App vor Davids Nachricht an den Agenten gehängt hat – steht sichtbar unter der Nachricht */
  mitgeschickt: { hinweis: string; notiz: string; projekt?: string }[];
  schritte: ProzessSchritt[];
  /** Die Antwort des Agenten – das Ergebnis der Runde */
  ausgabe: string | null;
  /** Änderungssätze des ADT-MCP aus dieser Runde, in der Reihenfolge ihres Entstehens */
  aenderungen: string[];
  /** Dateien, die der Agent in dieser Runde zum Download bereitgestellt hat */
  downloads: BereitgestellteDatei[];
  agent: string | null;
  /** Der Agent arbeitete mit seinem eigenen Modell statt mit dem des Chats (beauftragt, E-115) */
  modellVomAgenten: boolean;
  modell: string | null;
  verbrauch: VerbrauchSumme | null;
  /** Abbruch oder Fehler am Ende – steht sichtbar unter der Ausgabe, nicht im Prozess */
  abschluss: { art: "abbruch" | "fehler"; text: string }[];
  beginn: string | null;
  ende: string | null;
}

function neueRunde(schluessel: number, nutzer: Runde["nutzer"], zeitpunkt?: string): Runde {
  return {
    schluessel,
    nutzer,
    mitgeschickt: [],
    schritte: [],
    ausgabe: null,
    aenderungen: [],
    downloads: [],
    agent: null,
    modellVomAgenten: false,
    modell: null,
    verbrauch: null,
    abschluss: [],
    beginn: zeitpunkt ?? null,
    ende: zeitpunkt ?? null,
  };
}

/**
 * Tool-Aufrufe, die eine eigene Darstellung haben: Rückfrage als Dialog, Aufträge als Baum, Plan rechts in
 * der Spalte, bereitgestellte Dateien als Download unter der Antwort
 */
const eigeneDarstellung = new Set(["rueckfrage_stellen", "agent_beauftragen", "plan_setzen", "datei_bereitstellen"]);

/**
 * `laeuft`: Die letzte Runde ist noch im Gang. Dann ist ein Text des Agenten nur dann Ausgabe, wenn
 * danach nichts mehr kam – ruft er danach noch ein Tool auf, war es ein Zwischentext.
 */
export function bildeRunden(ereignisse: AnzeigeEreignis[], laeuft: boolean): Runde[] {
  const runden: Runde[] = [];
  const toolAufrufe = new Map<string, ToolAufrufDaten>();
  const auftraege = new Map<string, AuftragsDaten>();
  /** Aufträge seit der letzten Nachricht – sie kommen in denselben Baum */
  let auftragsGruppe: AuftragsDaten[] | null = null;
  // Aufrufe, die zu einem Vorschlag gehören (Copilot meldet den Vorschlag ggf. vor dem Tool-Start)
  const mitVorschlag = new Set(ereignisse.flatMap((e) => (e.art === "postfach" && e.aufrufId ? [e.aufrufId] : [])));
  let runde: Runde | null = null;

  const aktuelle = (zeitpunkt?: string): Runde => {
    if (!runde) {
      runde = neueRunde(runden.length, null, zeitpunkt);
      runden.push(runde);
    }
    if (zeitpunkt) runde.ende = zeitpunkt;
    return runde;
  };
  const aufruf = (id: string): ToolAufrufDaten => {
    const vorhanden = toolAufrufe.get(id);
    if (vorhanden) return vorhanden;
    const neu: ToolAufrufDaten = { aufrufId: id, toolName: "", argumente: null };
    toolAufrufe.set(id, neu);
    return neu;
  };

  for (const e of ereignisse) {
    if (e.art === "nutzer_nachricht") {
      runde = neueRunde(runden.length, { text: e.text, dateien: e.dateien, quelle: e.quelle }, e.zeitpunkt);
      runden.push(runde);
      auftragsGruppe = null;
      continue;
    }
    // Keep, Undo und Verwerfen kommen von David, oft viel später – sie verlängern die Dauer der Runde nicht
    const r = aktuelle(e.art.startsWith("adt_") ? undefined : e.zeitpunkt);
    switch (e.art) {
      case "mitgeschickt":
        r.mitgeschickt.push({ hinweis: e.hinweis, notiz: e.notiz, ...(e.projekt ? { projekt: e.projekt } : {}) });
        break;
      case "agent_nachricht":
        r.schritte.push({ art: "zwischentext", text: e.text });
        break;
      case "gedanke":
        r.schritte.push({ art: "gedanke", text: e.text });
        break;
      case "tool_start": {
        const daten = aufruf(e.aufrufId);
        daten.toolName = e.toolName;
        daten.argumente = e.argumente;
        if (!mitVorschlag.has(e.aufrufId) && !eigeneDarstellung.has(e.toolName)) r.schritte.push({ art: "tool", aufruf: daten });
        break;
      }
      case "tool_ende": {
        const daten = aufruf(e.aufrufId);
        daten.ende = { erfolgreich: e.erfolgreich, ergebnis: e.ergebnis };
        const id = e.erfolgreich ? findeAenderungsId(e.ergebnis) : null;
        if (id && !r.aenderungen.includes(id)) r.aenderungen.push(id);
        break;
      }
      case "postfach":
        // Meldungen zeigt schon der Tool-Aufruf; im Chat braucht es dafür nichts Eigenes.
        if (e.eintragsArt === "meldung") break;
        r.schritte.push({ art: "postfach", nr: e.postfachNr, eintragsArt: e.eintragsArt, ausfuehrung: e.aufrufId ? aufruf(e.aufrufId) : undefined });
        break;
      case "postfach_aktion":
        r.schritte.push({ art: "hinweis", text: e.text, details: e.details, ton: "ok" });
        break;
      case "hinweis":
        r.schritte.push({ art: "hinweis", text: e.text, ton: "leise" });
        break;
      case "workflow_lauf":
        r.schritte.push({ art: "workflow", laufNr: e.laufNr, workflowName: e.workflowName });
        break;
      case "auftrag_start": {
        const { art: _art, ...daten } = e;
        auftraege.set(e.auftragId, daten);
        if (auftragsGruppe) auftragsGruppe.push(daten);
        else {
          auftragsGruppe = [daten];
          r.schritte.push({ art: "auftraege", liste: auftragsGruppe });
        }
        break;
      }
      case "auftrag_ende": {
        const daten = auftraege.get(e.auftragId);
        if (daten) daten.ende = { erfolgreich: e.erfolgreich, ergebnis: e.ergebnis, abgebrochen: e.abgebrochen };
        // Was der beauftragte Agent am ABAP geändert hat, steht mit Keep/Undo auch unter dieser Runde
        for (const id of e.aenderungIds ?? []) if (!r.aenderungen.includes(id)) r.aenderungen.push(id);
        break;
      }
      case "agent":
        r.agent = e.name;
        r.modellVomAgenten = !!e.modellVomAgenten;
        break;
      case "modell":
        r.modell = e.modell;
        break;
      case "lauf_verbrauch": {
        const { art: _art, ...summe } = e;
        r.verbrauch = summe;
        break;
      }
      case "abbruch":
        r.abschluss.push({ art: "abbruch", text: e.text });
        break;
      case "fehler":
        r.abschluss.push({ art: "fehler", text: e.meldung });
        break;
      case "datei_bereitgestellt":
        // Dieselbe Datei zweimal bereitgestellt: einmal zeigen, mit dem neuesten Stand
        r.downloads = [...r.downloads.filter((d) => d.pfad !== e.datei.pfad), e.datei];
        break;
      case "adt_behalten":
        // Keep auf einen Entwurf speichert erst – der neue Änderungssatz steht dann mit unter der Runde
        for (const id of e.aenderungIds) if (!r.aenderungen.includes(id)) r.aenderungen.push(id);
        break;
      // adt_zurueckgenommen, adt_entwurf_verworfen: zeigt die Änderungsliste selbst
    }
  }

  // Ausgabe: der letzte Text des Agenten. Läuft die Runde noch, nur wenn danach nichts mehr kam.
  runden.forEach((r, i) => {
    const imGang = laeuft && i === runden.length - 1;
    const stelle = r.schritte.findLastIndex((s) => s.art === "zwischentext");
    if (stelle < 0 || (imGang && stelle !== r.schritte.length - 1)) return;
    const [text] = r.schritte.splice(stelle, 1);
    if (text.art === "zwischentext") r.ausgabe = text.text;
  });
  return runden;
}

/** Zugeklappt: was im Prozess steckt, z. B. „Gedacht · 4 Tools · 1 Freigabe“ */
export function prozessZusammenfassung(schritte: ProzessSchritt[]): string {
  const zaehle = (pruefe: (s: ProzessSchritt) => boolean) => schritte.filter(pruefe).length;
  const teile: string[] = [];
  const gedanken = zaehle((s) => s.art === "gedanke");
  const tools = zaehle((s) => s.art === "tool");
  const freigaben = zaehle((s) => s.art === "postfach" && s.eintragsArt === "freigabe");
  const fragen = zaehle((s) => s.art === "postfach" && s.eintragsArt === "rueckfrage");
  const auftraege = schritte.reduce((summe, s) => summe + (s.art === "auftraege" ? s.liste.length : 0), 0);
  const workflows = zaehle((s) => s.art === "workflow");
  if (gedanken > 0) teile.push("Gedacht");
  if (tools > 0) teile.push(`${tools} ${tools === 1 ? "Tool" : "Tools"}`);
  if (freigaben > 0) teile.push(`${freigaben} ${freigaben === 1 ? "Freigabe" : "Freigaben"}`);
  if (fragen > 0) teile.push(`${fragen} ${fragen === 1 ? "Rückfrage" : "Rückfragen"}`);
  if (auftraege > 0) teile.push(`${auftraege} ${auftraege === 1 ? "Auftrag" : "Aufträge"}`);
  if (workflows > 0) teile.push(`${workflows} Workflow`);
  if (teile.length === 0 && schritte.length > 0) teile.push(`${schritte.length} ${schritte.length === 1 ? "Schritt" : "Schritte"}`);
  return teile.join(" · ");
}

/** „12 s“ bzw. „2 min 5 s“ zwischen zwei Zeitpunkten; null, wenn unbekannt oder unter einer Sekunde */
export function dauer(beginn: string | null, ende: string | null): string | null {
  if (!beginn || !ende) return null;
  const sekunden = Math.round((new Date(ende).getTime() - new Date(beginn).getTime()) / 1000);
  if (!(sekunden >= 1)) return null;
  if (sekunden < 60) return `${sekunden} s`;
  return `${Math.floor(sekunden / 60)} min${sekunden % 60 ? ` ${sekunden % 60} s` : ""}`;
}
