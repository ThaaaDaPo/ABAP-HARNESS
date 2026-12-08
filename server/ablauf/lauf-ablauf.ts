// Der Ablauf-Baum eines Workflow-Laufs: die Bausteine in der Reihenfolge des Ablaufs (auch die noch
// offenen), darunter die Elemente eines Stapels, die Aufträge eines Orchestrators (auch verschachtelt), die Tool-Aufrufe
// jedes Agenten und Workflows, die ein Agent gestartet hat – mit deren eigenem Baum.
//
// Abbrechen lässt sich jeder laufende Baustein, jedes Element und jeder Auftrag (V-37).
import { istAktiv, type AblaufKnoten, type AblaufStatus } from "../../gemeinsam/ablauf.ts";
import { erreichbarVomStart, reihenfolge } from "../../gemeinsam/workflow/graph.ts";
import type { LaufSchritt, LaufStatus, WorkflowDefinition } from "../../gemeinsam/workflow/typen.ts";
import { holeAgent } from "../datenbank/agenten.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { credits } from "../datenbank/verbrauch.ts";
import * as laeufe from "../datenbank/workflow-laeufe.ts";
import { aktivitaet, creditsIm, imAbschnitt, kuerze, sortiert, type Eintrag } from "./aktivitaet.ts";

const laufStatus: Record<LaufStatus, AblaufStatus> = {
  laeuft: "laeuft",
  wartet: "wartet",
  erfolgreich: "fertig",
  fehlgeschlagen: "fehler",
  abgebrochen: "abgebrochen",
  unterbrochen: "abgebrochen",
};

interface Kontext {
  db: Datenbank;
  nr: number;
  schritte: LaufSchritt[];
  /** Nur in einem laufenden Lauf gibt es etwas abzubrechen */
  laufAktiv: boolean;
}

interface Baustein {
  id: string;
  name: string;
  typ: string;
  agentId?: string;
}

/** Die Bausteine in der Reihenfolge des Ablaufs; bei Läufen im alten Format so, wie sie im Protokoll stehen. */
function bausteine(definition: WorkflowDefinition | null, schritte: LaufSchritt[]): Baustein[] {
  if (!definition) return schritte.filter((s) => s.ebene === 0 && s.typ !== "start").map((s) => ({ id: s.knotenId, name: s.name, typ: String(s.typ) }));
  const erreichbar = erreichbarVomStart(definition);
  return reihenfolge(definition)
    .reihenfolge.filter((k) => k.typ !== "start" && erreichbar.has(k.id))
    .map((k) => ({ id: k.id, name: k.name, typ: k.typ, ...(k.typ === "agent" || k.typ === "orchestrator" ? { agentId: k.konfiguration.agentId } : {}) }));
}

export function ablaufDesLaufs(db: Datenbank, nr: number): AblaufKnoten[] {
  const lauf = laeufe.holeLauf(db, nr);
  if (!lauf) return [];
  const k: Kontext = { db, nr, schritte: laeufe.holeSchritte(db, nr), laufAktiv: istAktiv(laufStatus[lauf.status]) };
  const baum = bausteine(lauf.definition, k.schritte).map((b) => bausteinKnoten(k, b));
  baum.forEach(reicheWartenHoch);
  return baum;
}

/** Ein Workflow, den ein Agent gestartet hat – als Knoten mit seinem eigenen Baum. */
export function unterlaufKnoten(db: Datenbank, lauf: laeufe.LaufIntern): AblaufKnoten {
  const status = laufStatus[lauf.status];
  return {
    id: `l:${lauf.nr}`,
    art: "unterlauf",
    titel: `${lauf.workflowName} · Lauf #${lauf.nr}`,
    status,
    ...(lauf.fehler ? { meldung: lauf.fehler } : {}),
    gestartetAm: lauf.gestartetAm,
    beendetAm: lauf.beendetAm,
    credits: credits(lauf.verbrauch),
    laufNr: lauf.nr,
    ...(istAktiv(status) ? { abbrechen: { art: "lauf" as const, laufNr: lauf.nr } } : {}),
    kinder: ablaufDesLaufs(db, lauf.nr),
  };
}

/** Workflows, die der Agent dieser Aufgabe im Abschnitt gestartet hat */
export function unterlaeufe(db: Datenbank, aufgabeId: string, abschnitt: { von: string; bis: string | null }): Eintrag[] {
  return laeufe
    .holeLaeufeDesAufrufers(db, aufgabeId)
    .filter((l) => imAbschnitt(l.gestartetAm, abschnitt))
    .map((l) => ({ zeit: l.gestartetAm, knoten: unterlaufKnoten(db, l) }));
}

/** Was jede Zeile des Protokolls mitbringt: Status, Zeiten, Verbrauch, Abbrechen */
function ausZeile(k: Kontext, zeile: LaufSchritt, basis: Pick<AblaufKnoten, "art" | "titel"> & Partial<AblaufKnoten>): AblaufKnoten {
  const abbrechbar = k.laufAktiv && istAktiv(zeile.status) && ["agent", "orchestrator", "element", "auftrag"].includes(String(zeile.typ));
  return {
    id: `s:${zeile.schluessel}`,
    status: zeile.status,
    ...(zeile.meldung ? { meldung: zeile.meldung } : {}),
    gestartetAm: zeile.gestartetAm,
    beendetAm: zeile.beendetAm,
    ...(zeile.aufgabeId ? { aufgabeId: zeile.aufgabeId, credits: creditsIm(k.db, { aufgabeId: zeile.aufgabeId, von: zeile.gestartetAm, bis: zeile.beendetAm }) } : {}),
    schluessel: zeile.schluessel,
    ...(abbrechbar ? { abbrechen: { art: "schritt" as const, laufNr: k.nr, schluessel: zeile.schluessel } } : {}),
    kinder: [],
    ...basis,
  };
}

/** Strukturierte Ergebnisse stehen am Knoten; Text-Ergebnisse sind die letzte Nachricht des Agenten. */
function strukturErgebnis(zeile: LaufSchritt): Partial<AblaufKnoten> {
  if (zeile.status !== "fertig" || zeile.ergebnis === null || typeof zeile.ergebnis === "string") return {};
  return { ergebnis: kuerze(JSON.stringify(zeile.ergebnis, null, 2), 1500) };
}

function bausteinKnoten(k: Kontext, b: Baustein): AblaufKnoten {
  const agent = b.agentId ? (holeAgent(k.db, b.agentId)?.name ?? b.agentId) : undefined;
  const basis = { art: "baustein" as const, titel: b.name, typ: b.typ, ...(agent ? { agent } : {}) };
  const zeile = k.schritte.find((s) => s.ebene === 0 && s.knotenId === b.id);
  if (!zeile) return { id: `s:${b.id}`, status: "offen", kinder: [], ...basis };

  const elemente = k.schritte
    .filter((s) => s.typ === "element" && s.knotenId === b.id)
    .sort((x, y) => Number.parseInt(x.durchlauf, 10) - Number.parseInt(y.durchlauf, 10));
  if (elemente.length > 0) return { ...ausZeile(k, zeile, basis), kinder: elemente.map((e) => elementKnoten(k, e, agent)) };
  const knoten = ausZeile(k, zeile, { ...basis, ...(b.typ === "output" ? {} : strukturErgebnis(zeile)) });
  return { ...knoten, kinder: arbeit(k, zeile) };
}

function elementKnoten(k: Kontext, zeile: LaufSchritt, agent?: string): AblaufKnoten {
  const wert = (zeile.eingabe as { element?: unknown } | null)?.element;
  const text = wert === undefined ? undefined : kuerze(typeof wert === "string" ? wert : JSON.stringify(wert), 200);
  const knoten = ausZeile(k, zeile, { art: "element", titel: `Element ${zeile.durchlauf}`, ...(agent ? { agent } : {}), ...(text ? { text } : {}), ...strukturErgebnis(zeile) });
  return { ...knoten, kinder: arbeit(k, zeile) };
}

function auftragKnoten(k: Kontext, zeile: LaufSchritt): AblaufKnoten {
  const auftrag = (zeile.eingabe as { auftrag?: string } | null)?.auftrag;
  const knoten = ausZeile(k, zeile, { art: "auftrag", titel: `Auftrag #${zeile.durchlauf} → ${zeile.name}`, agent: zeile.name, ...(auftrag ? { text: auftrag } : {}) });
  return { ...knoten, kinder: arbeit(k, zeile) };
}

/** Was unter einer Zeile mit Agent passiert: seine Tools und Nachrichten, seine Aufträge, seine Unter-Läufe – nach Zeit. */
function arbeit(k: Kontext, zeile: LaufSchritt): AblaufKnoten[] {
  const liste: Eintrag[] = [];
  const abschnitt = { von: zeile.gestartetAm, bis: zeile.beendetAm };
  if (zeile.aufgabeId) {
    liste.push(...aktivitaet(k.db, { aufgabeId: zeile.aufgabeId, ...abschnitt, aktiv: k.laufAktiv && istAktiv(zeile.status) }));
    liste.push(...unterlaeufe(k.db, zeile.aufgabeId, abschnitt));
  }
  // Nur die eigenen Aufträge; die eines beauftragten Orchestrators hängen unter dessen Auftrag (E-117)
  for (const auftrag of k.schritte) {
    if (auftrag.typ === "auftrag" && laeufe.istDirektUnter(auftrag.schluessel, zeile.schluessel)) liste.push({ zeit: auftrag.gestartetAm, knoten: auftragKnoten(k, auftrag) });
  }
  return sortiert(liste);
}

/** Wartet irgendwo darunter jemand auf David, zeigt auch der laufende Knoten darüber „wartet“. */
export function reicheWartenHoch(knoten: AblaufKnoten): boolean {
  const unten = knoten.kinder.map(reicheWartenHoch).some(Boolean);
  if (unten && knoten.status === "laeuft") knoten.status = "wartet";
  return knoten.status === "wartet";
}
