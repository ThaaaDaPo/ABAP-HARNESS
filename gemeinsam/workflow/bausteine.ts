// Der Bausteinkatalog: je Typ Titel, Erklärung, Standardkonfiguration, Kurzfassung für die Fläche und
// welches Ergebnis der Baustein liefert (für Stapel-Quellen, Output und die Prüfung).
import { knotenMitId, vorgaenger } from "./graph.ts";
import type { BuilderUmgebung, DatenSchema, EingabeFeld, ErgebnisForm, Knoten, KnotenTyp, KnotenVon, SchemaFeld, WorkflowDefinition } from "./typen.ts";

export interface BausteinInfo {
  titel: string;
  /** Ein Satz für den Katalog */
  erklaerung: string;
  standard(): Knoten["konfiguration"];
}

export const bausteine: Record<KnotenTyp, BausteinInfo> = {
  start: {
    titel: "Start",
    erklaerung: "Einstieg: wie der Workflow startet (manuell, zeitgesteuert, durch einen Agenten).",
    standard: () => ({ manuell: true, durchAgent: false, zeitplan: null }),
  },
  input: {
    titel: "Input",
    erklaerung: "Texte, Dateien und Parameter, die beim Start abgefragt werden.",
    standard: () => ({ felder: [] }),
  },
  agent: {
    titel: "Agent",
    erklaerung: "Ein vorhandener Agent erledigt eine Aufgabe – mit seinen Tools, Skills und Regeln.",
    standard: () => ({ agentId: "", aufgabe: "", ergebnis: { art: "text" }, stapel: null }),
  },
  orchestrator: {
    titel: "Orchestrator",
    erklaerung: "Ein Orchestrator-Agent verfolgt ein Ziel und beauftragt dafür selbst seine Agenten.",
    standard: () => ({ agentId: "", ziel: "", anforderungen: "", ergebnis: { art: "text" }, stapel: null }),
  },
  output: {
    titel: "Output",
    erklaerung: "Zeigt ein Ergebnis am Ende an: als Text (Markdown), Tabelle oder Datei.",
    standard: () => ({ quelle: "", feld: "", darstellung: "markdown", spalten: [], dateiname: "ergebnis", dateiformat: "md" }),
  },
};

export const knotenTypen = Object.keys(bausteine) as KnotenTyp[];

/** Höchstzahl Elemente eines Stapels – mehr ist ein Fehler, nichts wird stillschweigend abgeschnitten */
export const maxStapelElemente = 100;

// ---------------------------------------------------------------------------------------------
// Ergebnisse der Bausteine
// ---------------------------------------------------------------------------------------------

/** Schema eines Eingabefelds, wie es weitergegeben wird. */
export function eingabeSchema(feld: EingabeFeld): SchemaFeld {
  const basis = { name: feld.name, titel: feld.titel, pflicht: feld.pflicht, ...(feld.beschreibung ? { beschreibung: feld.beschreibung } : {}) };
  switch (feld.art) {
    case "zahl":
      return { ...basis, typ: "zahl" };
    case "ja_nein":
      return { ...basis, typ: "ja_nein" };
    case "auswahl":
      return { ...basis, typ: "auswahl", werte: feld.werte ?? [] };
    case "datei":
      return { ...basis, typ: "objekt", felder: [{ name: "dateiname", typ: "text", pflicht: true }, { name: "inhalt", typ: "text", pflicht: true }] };
    default:
      return { ...basis, typ: "text" };
  }
}

/** Was eine einzelne Ausführung eines Agenten oder Orchestrators liefert. */
export function ergebnisSchema(form: ErgebnisForm): DatenSchema {
  return form.art === "text" ? { typ: "text" } : { typ: "objekt", felder: form.felder };
}

/**
 * Ergebnis eines Stapels: je Element ein Eintrag in der Reihenfolge der Liste. Bei Text-Ergebnissen
 * { ergebnis }, bei Strukturen deren Felder. Ist ein Element fehlgeschlagen, steht nur `fehler` darin.
 */
export function stapelSchema(form: ErgebnisForm): DatenSchema {
  const felder: SchemaFeld[] = form.art === "text" ? [{ name: "ergebnis", typ: "text", pflicht: false }] : form.felder.map((f) => ({ ...f, pflicht: false }));
  return { typ: "liste", element: { typ: "objekt", felder: [...felder, { name: "fehler", titel: "Fehler", typ: "text", pflicht: false }] } };
}

/** Das Ergebnis eines Bausteins, so wie die folgenden es bekommen. Null = liefert nichts. */
export function ausgabeVon(knoten: Knoten): DatenSchema | null {
  switch (knoten.typ) {
    case "input":
      return { typ: "objekt", felder: knoten.konfiguration.felder.map(eingabeSchema) };
    case "agent":
    case "orchestrator":
      return knoten.konfiguration.stapel ? stapelSchema(knoten.konfiguration.ergebnis) : ergebnisSchema(knoten.konfiguration.ergebnis);
    default:
      return null;
  }
}

/** Eine Liste, über die ein Baustein laufen kann: Ergebnis eines vorherigen Bausteins oder ein Feld davon. */
export interface ListenQuelle {
  quelle: string;
  feld: string;
  titel: string;
}

/** Listen, die vor diesem Baustein vorliegen – Auswahl für die Stapelverarbeitung. */
export function listenQuellen(definition: WorkflowDefinition, knotenId: string): ListenQuelle[] {
  const quellen: ListenQuelle[] = [];
  for (const knoten of vorgaenger(definition, knotenId)) {
    const schema = ausgabeVon(knoten);
    if (schema?.typ === "liste") quellen.push({ quelle: knoten.id, feld: "", titel: `${knoten.name} (alle Einträge)` });
    if (schema?.typ === "objekt") {
      for (const feld of schema.felder ?? []) if (feld.typ === "liste") quellen.push({ quelle: knoten.id, feld: feld.name, titel: `${knoten.name} › ${feld.titel || feld.name}` });
    }
  }
  return quellen;
}

/** Bausteine vor diesem, die ein Ergebnis liefern – Auswahl für den Output. */
export function ergebnisQuellen(definition: WorkflowDefinition, knotenId: string): Knoten[] {
  return vorgaenger(definition, knotenId).filter((k) => ausgabeVon(k) !== null);
}

/** Schema des Werts, den ein Output zeigt bzw. über den ein Stapel läuft. */
export function schemaVonQuelle(definition: WorkflowDefinition, quelle: string, feld: string): DatenSchema | null {
  const knoten = knotenMitId(definition, quelle);
  const schema = knoten ? ausgabeVon(knoten) : null;
  if (!schema || !feld) return schema;
  if (schema.typ !== "objekt") return null;
  return schema.felder?.find((f) => f.name === feld) ?? null;
}

// ---------------------------------------------------------------------------------------------
// Kurzfassung für die Karte auf der Fläche
// ---------------------------------------------------------------------------------------------

const wochentage = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

function zeitplanText(start: KnotenVon<"start">["konfiguration"]): string {
  const plan = start.zeitplan;
  if (!plan) return "";
  if (plan.art === "intervall") return `alle ${plan.minuten} min`;
  return `${plan.uhrzeit} ${plan.wochentage.map((t) => wochentage[t]).join(", ")}`;
}

export function zusammenfassung(knoten: Knoten, definition: WorkflowDefinition, umgebung: BuilderUmgebung): string {
  const agentName = (id: string) => umgebung.agenten.find((a) => a.id === id)?.name ?? id;
  const stapelText = (k: KnotenVon<"agent"> | KnotenVon<"orchestrator">) => {
    const stapel = k.konfiguration.stapel;
    if (!stapel) return "";
    const quelle = knotenMitId(definition, stapel.quelle)?.name ?? stapel.quelle;
    return ` · je Element aus ${quelle}${stapel.feld ? ` › ${stapel.feld}` : ""}`;
  };
  switch (knoten.typ) {
    case "start": {
      const c = knoten.konfiguration;
      return [c.manuell && "manuell", c.durchAgent && "durch Agent", zeitplanText(c)].filter(Boolean).join(" · ") || "kein Auslöser";
    }
    case "input":
      return knoten.konfiguration.felder.length === 0 ? "keine Felder" : knoten.konfiguration.felder.map((f) => f.titel || f.name).join(", ");
    case "agent":
      return (knoten.konfiguration.agentId ? agentName(knoten.konfiguration.agentId) : "kein Agent gewählt") + stapelText(knoten);
    case "orchestrator":
      return (knoten.konfiguration.agentId ? agentName(knoten.konfiguration.agentId) : "kein Orchestrator gewählt") + stapelText(knoten);
    case "output": {
      const c = knoten.konfiguration;
      const quelle = knotenMitId(definition, c.quelle)?.name ?? "keine Quelle";
      const art = { markdown: "Text", tabelle: "Tabelle", datei: `Datei .${c.dateiformat}` }[c.darstellung];
      return `${art} aus ${quelle}${c.feld ? ` › ${c.feld}` : ""}`;
    }
  }
}
