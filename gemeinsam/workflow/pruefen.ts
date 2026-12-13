// Prüfung eines Workflows – im Builder (live) und im Server (vor jedem Lauf) mit derselben Funktion.
// Dazu: Workflow-Dateien einlesen (fehlende Angaben ergänzen, alte Formate erkennen) und die
// Eingaben eines Starts prüfen.
import { ausgabeVon, bausteine, knotenTypen, listenQuellen, schemaVonQuelle } from "./bausteine.ts";
import { eingehend, erreichbarVomStart, knotenMitId, reihenfolge, vorgaenger } from "./graph.ts";
import { feldNameMuster, pruefeSchemaDefinition } from "./schema.ts";
import type { Befund, BuilderUmgebung, EingabeDatei, EingabeFeld, Kante, Knoten, KnotenTyp, KnotenVon, StartKonfiguration, WorkflowDefinition, Zeitplan } from "./typen.ts";

/** Datei ist kaputt (kein Workflow oder ungültige Angaben). */
export class AufbauFehler extends Error {}

/** Datei aus einer früheren Version: bleibt unverändert liegen, lässt sich aber nicht öffnen oder ausführen. */
export class InkompatibelFehler extends Error {}

const istObjekt = (wert: unknown): wert is Record<string, any> => typeof wert === "object" && wert !== null && !Array.isArray(wert);

// ---------------------------------------------------------------------------------------------
// Zugriff auf Start und Input
// ---------------------------------------------------------------------------------------------

export const startKnoten = (definition: WorkflowDefinition) => definition.knoten.find((k): k is KnotenVon<"start"> => k.typ === "start");

/** Wie der Workflow starten darf. Ohne Start-Baustein: gar nicht. */
export function startVon(definition: WorkflowDefinition): StartKonfiguration {
  return startKnoten(definition)?.konfiguration ?? { manuell: false, durchAgent: false, zeitplan: null };
}

/** Die Eingabefelder des Input-Bausteins; ohne Input keine. */
export function eingabeFelder(definition: WorkflowDefinition): EingabeFeld[] {
  return definition.knoten.find((k): k is KnotenVon<"input"> => k.typ === "input")?.konfiguration.felder ?? [];
}

// ---------------------------------------------------------------------------------------------
// Prüfung
// ---------------------------------------------------------------------------------------------

export function pruefeWorkflow(definition: WorkflowDefinition, umgebung: BuilderUmgebung): Befund[] {
  const befunde: Befund[] = [];
  const fehler = (text: string, knoten?: string) => befunde.push({ schwere: "fehler", text, ...(knoten ? { knoten } : {}) });
  const warnung = (text: string, knoten?: string) => befunde.push({ schwere: "warnung", text, ...(knoten ? { knoten } : {}) });

  if (!definition.name.trim()) fehler("Der Workflow braucht einen Namen.");
  if (!(definition.einstellungen.creditLimit > 0)) fehler("Das Credit-Limit muss größer als 0 sein.");

  // Kennungen und Anzahl je Typ
  const ids = new Set<string>();
  for (const knoten of definition.knoten) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(knoten.id)) fehler(`Ungültige Kennung „${knoten.id}“.`, knoten.id);
    if (ids.has(knoten.id)) fehler(`Kennung „${knoten.id}“ gibt es doppelt.`, knoten.id);
    ids.add(knoten.id);
  }
  const anzahl = (typ: KnotenTyp) => definition.knoten.filter((k) => k.typ === typ).length;
  if (anzahl("start") !== 1) fehler(anzahl("start") === 0 ? "Der Start-Baustein fehlt." : "Es darf nur einen Start-Baustein geben.");
  if (anzahl("input") > 1) fehler("Es darf nur einen Input-Baustein geben – er kann beliebig viele Felder haben.");
  if (anzahl("output") === 0 && definition.knoten.length > 1) warnung("Kein Output – der Lauf zeigt am Ende kein Ergebnis.");
  if (befunde.some((b) => b.text.includes("Kennung"))) return befunde;

  // Verbindungen
  for (const kante of definition.kanten) {
    const von = knotenMitId(definition, kante.von);
    const nach = knotenMitId(definition, kante.nach);
    if (!von || !nach) {
      fehler(`Verbindung ${kante.id} zeigt auf einen Baustein, den es nicht gibt.`);
      continue;
    }
    if (von.id === nach.id) fehler("Verbindung auf sich selbst.", von.id);
    if (nach.typ === "start") fehler("Der Start kann keine eingehende Verbindung haben.", nach.id);
    if (von.typ === "output") fehler("Nach einem Output kommt nichts mehr.", von.id);
  }
  for (const knoten of reihenfolge(definition).zyklus) fehler("Ist Teil eines Kreises. Wiederholungen organisiert der Orchestrator, Listen die Stapelverarbeitung.", knoten.id);
  const erreichbar = erreichbarVomStart(definition);
  for (const knoten of definition.knoten) {
    if (knoten.typ !== "start" && eingehend(definition, knoten.id).length === 0) fehler("Hat keine eingehende Verbindung.", knoten.id);
    else if (!erreichbar.has(knoten.id)) warnung("Ist vom Start aus nicht erreichbar und läuft nie.", knoten.id);
  }

  // Je Baustein
  for (const knoten of definition.knoten) pruefeKnoten(knoten, definition, umgebung, fehler, warnung);
  return befunde;
}

type Melder = (text: string, knoten?: string) => void;

function pruefeKnoten(knoten: Knoten, definition: WorkflowDefinition, umgebung: BuilderUmgebung, fehler: Melder, warnung: Melder): void {
  const agentMit = (id: string) => umgebung.agenten.find((a) => a.id === id);
  switch (knoten.typ) {
    case "start": {
      const c = knoten.konfiguration;
      if (!c.manuell && !c.durchAgent && !c.zeitplan) warnung("Kein Auslöser angehakt – der Workflow startet nie.", knoten.id);
      if (c.durchAgent && !definition.beschreibung.trim()) warnung("Ohne Beschreibung des Workflows kann ein Agent nicht erkennen, wofür er da ist.", knoten.id);
      if (c.zeitplan) {
        for (const feld of eingabeFelder(definition)) {
          if (feld.pflicht && (feld.standard === undefined || feld.standard === "")) fehler(`Zeitgesteuert, aber die Pflicht-Eingabe „${feld.titel || feld.name}“ hat keinen Standardwert.`, knoten.id);
        }
      }
      return;
    }
    case "input": {
      const felder = knoten.konfiguration.felder;
      if (felder.length === 0) warnung("Keine Felder – der Input fragt nichts ab.", knoten.id);
      const namen = new Set<string>();
      for (const feld of felder) {
        if (!feldNameMuster.test(feld.name)) fehler(`„${feld.name}“ ist kein gültiger Feldname (Buchstaben, Ziffern, _).`, knoten.id);
        if (namen.has(feld.name)) fehler(`Feld „${feld.name}“ gibt es doppelt.`, knoten.id);
        namen.add(feld.name);
        if (feld.art === "auswahl" && !(feld.werte && feld.werte.length > 0)) fehler(`Feld „${feld.titel || feld.name}“: Auswahl ohne Werte.`, knoten.id);
        if (feld.art === "datei" && feld.standard !== undefined) fehler(`Feld „${feld.titel || feld.name}“: Dateien haben keinen Standardwert.`, knoten.id);
      }
      return;
    }
    case "agent": {
      const c = knoten.konfiguration;
      if (!c.agentId) fehler("Kein Agent gewählt.", knoten.id);
      else if (!agentMit(c.agentId)) fehler(`Den Agenten „${c.agentId}“ gibt es nicht. Bitte auf der Agenten-Seite anlegen oder einen anderen wählen.`, knoten.id);
      else if (agentMit(c.agentId)!.beauftragt.length > 0) warnung("Dieser Agent ist ein Orchestrator – andere beauftragen kann er nur im Orchestrator-Baustein, hier arbeitet er allein.", knoten.id);
      if (!c.aufgabe.trim()) fehler("Die Aufgabe fehlt.", knoten.id);
      pruefeErgebnisUndStapel(knoten, definition, fehler);
      return;
    }
    case "orchestrator": {
      const c = knoten.konfiguration;
      const agent = c.agentId ? agentMit(c.agentId) : undefined;
      if (!c.agentId) fehler("Kein Orchestrator-Agent gewählt.", knoten.id);
      else if (!agent) fehler(`Den Agenten „${c.agentId}“ gibt es nicht. Bitte auf der Agenten-Seite anlegen oder einen anderen wählen.`, knoten.id);
      else if (agent.beauftragt.length === 0) fehler(`„${agent.name}“ darf keine anderen Agenten beauftragen. Auf der Agenten-Seite unter „Darf beauftragen“ Agenten anhaken.`, knoten.id);
      else {
        // Wen er tatsächlich beauftragen kann: vorhanden und nicht er selbst (Orchestratoren beauftragen weiter, E-117)
        const nutzbar = agent.beauftragt.filter((id) => id !== agent.id && agentMit(id));
        if (nutzbar.length === 0) fehler(`„${agent.name}“ hat keine Agenten, die er beauftragen kann.`, knoten.id);
        else if (nutzbar.length < agent.beauftragt.length) warnung("Nicht alle seine Agenten stehen zur Wahl – gelöschte lässt er aus.", knoten.id);
      }
      if (!c.ziel.trim()) fehler("Das Ziel fehlt.", knoten.id);
      pruefeErgebnisUndStapel(knoten, definition, fehler);
      return;
    }
    case "output": {
      const c = knoten.konfiguration;
      if (!c.quelle) return fehler("Keine Quelle gewählt: Welches Ergebnis soll gezeigt werden?", knoten.id);
      if (!vorgaenger(definition, knoten.id).some((k) => k.id === c.quelle)) return fehler("Die Quelle liegt nicht vor diesem Output.", knoten.id);
      const quelle = knotenMitId(definition, c.quelle)!;
      if (!ausgabeVon(quelle)) return fehler(`„${quelle.name}“ liefert kein Ergebnis.`, knoten.id);
      const schema = schemaVonQuelle(definition, c.quelle, c.feld);
      if (!schema) return fehler(`„${quelle.name}“ hat kein Feld „${c.feld}“.`, knoten.id);
      if (c.darstellung === "tabelle" && schema.typ !== "liste" && schema.typ !== "beliebig") warnung("Eine Tabelle braucht eine Liste – es wird eine Zeile.", knoten.id);
      if (c.darstellung === "datei" && !/^[A-Za-z0-9äöüÄÖÜß _.-]{1,60}$/.test(c.dateiname)) fehler("Dateiname: 1 bis 60 Zeichen, nur Buchstaben, Ziffern, Leerzeichen, - _ .", knoten.id);
      return;
    }
  }
}

function pruefeErgebnisUndStapel(knoten: KnotenVon<"agent"> | KnotenVon<"orchestrator">, definition: WorkflowDefinition, fehler: Melder): void {
  const { ergebnis, stapel } = knoten.konfiguration;
  if (ergebnis.art === "struktur") {
    if (ergebnis.felder.length === 0) fehler("Strukturiertes Ergebnis ohne Felder.", knoten.id);
    for (const text of pruefeSchemaDefinition(ergebnis.felder, "Ergebnis")) fehler(text, knoten.id);
  }
  if (!stapel) return;
  if (!(Number.isInteger(stapel.parallel) && stapel.parallel >= 1 && stapel.parallel <= 5)) fehler("Stapel: 1 bis 5 gleichzeitig.", knoten.id);
  if (!stapel.quelle) return fehler("Stapel: Keine Liste gewählt.", knoten.id);
  if (!listenQuellen(definition, knoten.id).some((q) => q.quelle === stapel.quelle && q.feld === stapel.feld)) {
    fehler("Stapel: Die gewählte Liste liegt vor diesem Baustein nicht (mehr) vor. Bitte neu wählen.", knoten.id);
  }
}

// ---------------------------------------------------------------------------------------------
// Datei einlesen
// ---------------------------------------------------------------------------------------------

/** Ein neuer Workflow: Start und Output, verbunden über nichts – der Anwender setzt die Bausteine dazwischen. */
export function leererWorkflow(name: string): WorkflowDefinition {
  return {
    version: 3,
    name,
    beschreibung: "",
    aktiv: true,
    einstellungen: { creditLimit: 500, zeitlimitMinuten: 0 },
    knoten: [{ id: "start", typ: "start", name: "Start", position: { x: 0, y: 0 }, konfiguration: bausteine.start.standard() as StartKonfiguration }],
    kanten: [],
  };
}

/**
 * Aus dem Inhalt einer Datei (oder dem Stand im Builder) eine vollständige Definition machen: fehlende
 * Angaben aus dem Standard ergänzen, Unsinniges ablehnen. Alte Formate werfen InkompatibelFehler.
 */
export function normalisiere(roh: unknown): WorkflowDefinition {
  if (!istObjekt(roh)) throw new AufbauFehler("Kein Workflow (erwartet ein JSON-Objekt).");
  if (roh.version !== 3) {
    const alt = roh.version === 2 ? "Version 2 (Builder mit Tool-, Bedingungs- und Schleifen-Bausteinen)" : Array.isArray(roh.schritte) ? "Version 1 (Schrittliste)" : `unbekannter Version ${JSON.stringify(roh.version ?? null)}`;
    throw new InkompatibelFehler(
      `Workflow aus ${alt} – nicht kompatibel mit den fünf Bausteinen. Die Datei bleibt unverändert liegen; bitte den Ablauf neu bauen (Start, Input, Agent/Orchestrator, Output) und die alte Datei danach löschen.`,
    );
  }
  const einstellungen = istObjekt(roh.einstellungen) ? roh.einstellungen : {};
  const definition: WorkflowDefinition = {
    version: 3,
    name: String(roh.name ?? "").trim(),
    beschreibung: String(roh.beschreibung ?? ""),
    aktiv: roh.aktiv !== false,
    einstellungen: {
      creditLimit: Number(einstellungen.creditLimit ?? 500),
      zeitlimitMinuten: Math.max(0, Math.round(Number(einstellungen.zeitlimitMinuten ?? 0)) || 0),
    },
    knoten: (Array.isArray(roh.knoten) ? roh.knoten : []).map(normalisiereKnoten),
    kanten: (Array.isArray(roh.kanten) ? roh.kanten : []).map((kante: unknown, i: number): Kante => {
      if (!istObjekt(kante)) throw new AufbauFehler(`Verbindung ${i + 1} ist kein Objekt.`);
      return { id: String(kante.id ?? `v${i + 1}`), von: String(kante.von ?? ""), nach: String(kante.nach ?? "") };
    }),
  };
  return definition;
}

function normalisiereKnoten(roh: unknown, i: number): Knoten {
  if (!istObjekt(roh)) throw new AufbauFehler(`Baustein ${i + 1} ist kein Objekt.`);
  const typ = String(roh.typ ?? "") as KnotenTyp;
  if (!knotenTypen.includes(typ)) throw new AufbauFehler(`Baustein ${i + 1}: unbekannter Typ „${typ}“. Es gibt nur ${knotenTypen.join(", ")}.`);
  const position = istObjekt(roh.position) ? roh.position : {};
  // Fehlende Angaben aus dem Standard ergänzen, Vorhandenes behalten
  const konfiguration: Record<string, any> = { ...(bausteine[typ].standard() as object), ...(istObjekt(roh.konfiguration) ? roh.konfiguration : {}) };
  if (typ === "start") konfiguration.zeitplan = normalisiereZeitplan(konfiguration.zeitplan);
  if (typ === "agent" || typ === "orchestrator") {
    if (!istObjekt(konfiguration.ergebnis) || (konfiguration.ergebnis.art !== "text" && !Array.isArray(konfiguration.ergebnis.felder))) konfiguration.ergebnis = { art: "text" };
    konfiguration.stapel = istObjekt(konfiguration.stapel)
      ? { quelle: String(konfiguration.stapel.quelle ?? ""), feld: String(konfiguration.stapel.feld ?? ""), parallel: Math.round(Number(konfiguration.stapel.parallel ?? 3)) }
      : null;
  }
  let notiz = roh.notiz ? String(roh.notiz) : "";
  if (typ === "orchestrator" && Array.isArray(konfiguration.agenten)) {
    // Stand vom 2026-12-03 vormittags: Agenten, Modell und Höchstzahl standen im Baustein. Jetzt stehen
    // sie beim Orchestrator-Agenten – die frühere Auswahl bleibt als Notiz erhalten.
    if (konfiguration.agenten.length > 0) notiz = `${notiz ? `${notiz}\n` : ""}Früher hier ausgewählte Agenten: ${konfiguration.agenten.join(", ")} – jetzt einen Orchestrator-Agenten wählen, der sie beauftragen darf.`;
    delete konfiguration.agenten;
    delete konfiguration.modell;
    delete konfiguration.maxAuftraege;
  }
  return {
    id: String(roh.id ?? ""),
    typ,
    name: String(roh.name ?? bausteine[typ].titel),
    position: { x: Number(position.x) || 0, y: Number(position.y) || 0 },
    ...(notiz ? { notiz } : {}),
    konfiguration,
  } as Knoten;
}

/** Prüft einen Zeitplan aus einer Datei oder dem Browser. Wirft AufbauFehler mit lesbarer Meldung; kein Zeitplan → null. */
export function normalisiereZeitplan(roh: unknown): Zeitplan | null {
  if (!istObjekt(roh)) return null;
  if (roh.art === "intervall") {
    const minuten = Math.round(Number(roh.minuten));
    if (!(minuten >= 1 && minuten <= 10080)) throw new AufbauFehler("Zeitplan: alle 1 bis 10080 Minuten.");
    return { art: "intervall", minuten };
  }
  if (roh.art === "uhrzeit") {
    const uhrzeit = String(roh.uhrzeit ?? "");
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(uhrzeit)) throw new AufbauFehler("Zeitplan: Uhrzeit als HH:MM.");
    const tage = Array.isArray(roh.wochentage) ? [...new Set(roh.wochentage.map(Number).filter((t: number) => t >= 0 && t <= 6))] as number[] : [];
    if (tage.length === 0) throw new AufbauFehler("Zeitplan: mindestens einen Wochentag anhaken.");
    return { art: "uhrzeit", uhrzeit, wochentage: tage.sort() };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Eingaben eines Starts
// ---------------------------------------------------------------------------------------------

/** So viel Text einer Datei geht höchstens in die Nachricht an die KI (Zeichen); längerer wird beim Hochladen gekürzt */
export const maxDateiZeichen = 200_000;

/** Eingaben eines Starts prüfen und Standardwerte einsetzen. Wirft AufbauFehler mit verständlichem Text. */
export function pruefeStartEingaben(definition: WorkflowDefinition, roh: Record<string, unknown>): Record<string, unknown> {
  const felder = eingabeFelder(definition);
  const ergebnis: Record<string, unknown> = {};
  const fehler: string[] = [];
  for (const feld of felder) {
    const name = feld.titel || feld.name;
    let wert = roh[feld.name];
    if (wert === undefined || wert === null || wert === "") wert = feld.standard;
    if (wert === undefined || wert === null || wert === "") {
      if (feld.pflicht) fehler.push(`Die Eingabe „${name}“ fehlt.`);
      continue;
    }
    switch (feld.art) {
      case "zahl":
        // Formulare liefern Text: einmalig und eindeutig umwandeln
        if (typeof wert === "string" && wert.trim() !== "" && !Number.isNaN(Number(wert))) wert = Number(wert);
        if (typeof wert !== "number" || !Number.isFinite(wert)) fehler.push(`„${name}“ muss eine Zahl sein.`);
        break;
      case "ja_nein":
        if (wert === "true" || wert === "false") wert = wert === "true";
        if (typeof wert !== "boolean") fehler.push(`„${name}“ muss ja oder nein sein.`);
        break;
      case "auswahl":
        if (typeof wert !== "string" || !(feld.werte ?? []).includes(wert)) fehler.push(`„${name}“: erlaubt sind ${(feld.werte ?? []).join(", ")}.`);
        break;
      case "datei": {
        const datei = wert as Partial<EingabeDatei>;
        if (!istObjekt(datei) || typeof datei.dateiname !== "string" || typeof datei.inhalt !== "string") fehler.push(`„${name}“ muss eine Datei sein.`);
        else if (datei.inhalt.length > maxDateiZeichen) fehler.push(`„${name}“: Die Datei ist zu groß (höchstens ${maxDateiZeichen.toLocaleString("de-DE")} Zeichen).`);
        // Art, Größe und Ablage kommen vom Server (Datei-Eingaben beim Start); sie bleiben erhalten
        else
          wert = {
            dateiname: datei.dateiname,
            inhalt: datei.inhalt,
            ...(datei.art ? { art: datei.art } : {}),
            ...(typeof datei.groesse === "number" ? { groesse: datei.groesse } : {}),
            ...(typeof datei.pfad === "string" ? { pfad: datei.pfad } : {}),
            ...(datei.bildFuersModell ? { bildFuersModell: true } : {}),
            ...(datei.hinweis ? { hinweis: datei.hinweis } : {}),
          };
        break;
      }
      default:
        if (typeof wert !== "string") wert = String(wert);
    }
    ergebnis[feld.name] = wert;
  }
  for (const name of Object.keys(roh)) if (!felder.some((f) => f.name === name)) fehler.push(`Die Eingabe „${name}“ kennt der Workflow nicht.`);
  if (fehler.length > 0) throw new AufbauFehler(fehler.join(" "));
  return ergebnis;
}
