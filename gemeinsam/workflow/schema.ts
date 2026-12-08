// Datenschemas für strukturierte Ergebnisse von Agenten und Orchestrator: Werte prüfen, als JSON Schema
// für ergebnis_melden ausgeben, Feldnamen prüfen. Deterministisch, ohne KI. Server (Prüfung der
// gemeldeten Ergebnisse) und Builder (Ergebnisfelder bearbeiten) benutzen dieselben Funktionen.
import type { DatenSchema, DatenTyp, SchemaFeld } from "./typen.ts";

export const beliebig: DatenSchema = { typ: "beliebig" };

export const typNamen: Record<DatenTyp, string> = {
  text: "Text",
  zahl: "Zahl",
  ganzzahl: "Ganzzahl",
  ja_nein: "Ja/Nein",
  auswahl: "Auswahl",
  liste: "Liste",
  objekt: "Objekt",
  beliebig: "beliebig",
};

/** Kurzer Text für die Anzeige, z. B. "Liste von Objekt" oder "Auswahl (gruen, gelb, rot)". */
export function typText(schema: DatenSchema): string {
  if (schema.typ === "liste") return schema.element ? `Liste von ${typText(schema.element)}` : "Liste";
  if (schema.typ === "auswahl" && schema.werte?.length) return `Auswahl (${schema.werte.join(", ")})`;
  return typNamen[schema.typ];
}

/** Was JavaScript für einen Wert hält – für Fehlermeldungen. */
export function wertTyp(wert: unknown): string {
  if (wert === null) return "null";
  if (wert === undefined) return "nichts";
  if (Array.isArray(wert)) return "Liste";
  if (typeof wert === "string") return "Text";
  if (typeof wert === "number") return "Zahl";
  if (typeof wert === "boolean") return "Ja/Nein";
  return "Objekt";
}

const istObjekt = (wert: unknown): wert is Record<string, unknown> => typeof wert === "object" && wert !== null && !Array.isArray(wert);

/**
 * Prüft einen Wert streng gegen das Schema. Liefert die Fehler als verständliche Sätze, leer = gültig.
 * Es wird nichts umgewandelt: "3" ist keine Zahl, "ja" kein Ja/Nein. Unbekannte Felder in Objekten
 * sind erlaubt (Tools liefern oft mehr, als beschrieben ist).
 */
export function pruefeWert(schema: DatenSchema, wert: unknown, ort = "Ergebnis"): string[] {
  const fehler: string[] = [];
  pruefe(schema, wert, ort, fehler);
  return fehler;
}

function pruefe(schema: DatenSchema, wert: unknown, ort: string, fehler: string[]): void {
  if (fehler.length >= 20) return; // Bei völlig falschen Daten reicht ein Anfang
  switch (schema.typ) {
    case "beliebig":
      return;
    case "text":
      if (typeof wert !== "string") fehler.push(`${ort}: erwartet Text, bekommen ${wertTyp(wert)}.`);
      return;
    case "auswahl":
      if (typeof wert !== "string") fehler.push(`${ort}: erwartet einen der Werte ${(schema.werte ?? []).join(", ")}, bekommen ${wertTyp(wert)}.`);
      else if (schema.werte && !schema.werte.includes(wert)) fehler.push(`${ort}: „${wert}“ ist nicht erlaubt. Erlaubt: ${schema.werte.join(", ")}.`);
      return;
    case "zahl":
      if (typeof wert !== "number" || !Number.isFinite(wert)) fehler.push(`${ort}: erwartet Zahl, bekommen ${wertTyp(wert)}.`);
      return;
    case "ganzzahl":
      if (typeof wert !== "number" || !Number.isInteger(wert)) fehler.push(`${ort}: erwartet Ganzzahl, bekommen ${typeof wert === "number" ? wert : wertTyp(wert)}.`);
      return;
    case "ja_nein":
      if (typeof wert !== "boolean") fehler.push(`${ort}: erwartet true oder false, bekommen ${wertTyp(wert)}.`);
      return;
    case "liste":
      if (!Array.isArray(wert)) {
        fehler.push(`${ort}: erwartet Liste, bekommen ${wertTyp(wert)}.`);
        return;
      }
      if (schema.element) wert.forEach((element, i) => pruefe(schema.element!, element, `${ort}[${i}]`, fehler));
      return;
    case "objekt":
      if (!istObjekt(wert)) {
        fehler.push(`${ort}: erwartet Objekt, bekommen ${wertTyp(wert)}.`);
        return;
      }
      for (const feld of schema.felder ?? []) {
        const inhalt = wert[feld.name];
        if (inhalt === undefined || inhalt === null) {
          if (feld.pflicht) fehler.push(`${ort}.${feld.name}: Pflichtfeld fehlt.`);
          continue;
        }
        pruefe(feld, inhalt, `${ort}.${feld.name}`, fehler);
      }
  }
}

// ---------------------------------------------------------------------------------------------
// JSON Schema (ergebnis_melden)
// ---------------------------------------------------------------------------------------------

/** Datenschema → JSON Schema (für das Tool ergebnis_melden). */
export function alsJsonSchema(schema: DatenSchema): Record<string, unknown> {
  const basis: Record<string, unknown> = schema.beschreibung ? { description: schema.beschreibung } : {};
  switch (schema.typ) {
    case "text":
      return { ...basis, type: "string" };
    case "auswahl":
      return { ...basis, type: "string", enum: schema.werte ?? [] };
    case "zahl":
      return { ...basis, type: "number" };
    case "ganzzahl":
      return { ...basis, type: "integer" };
    case "ja_nein":
      return { ...basis, type: "boolean" };
    case "liste":
      return { ...basis, type: "array", items: schema.element ? alsJsonSchema(schema.element) : {} };
    case "objekt":
      return {
        ...basis,
        type: "object",
        properties: Object.fromEntries((schema.felder ?? []).map((f) => [f.name, alsJsonSchema(f)])),
        required: (schema.felder ?? []).filter((f) => f.pflicht).map((f) => f.name),
      };
    case "beliebig":
      return basis;
  }
}

/** Feldnamen, die als Bezeichner taugen (für Ergebnis- und Eingabefelder). */
export const feldNameMuster = /^[A-Za-z_][A-Za-z0-9_]{0,59}$/;

/** Prüft die Definition eines Schemas (Namen, Auswahlwerte) – für den Schema-Editor und die Workflow-Prüfung. */
export function pruefeSchemaDefinition(felder: SchemaFeld[], ort: string): string[] {
  const fehler: string[] = [];
  const namen = new Set<string>();
  for (const feld of felder) {
    if (!feldNameMuster.test(feld.name)) fehler.push(`${ort}: „${feld.name}“ ist kein gültiger Feldname (Buchstaben, Ziffern, _).`);
    if (namen.has(feld.name)) fehler.push(`${ort}: Feld „${feld.name}“ gibt es doppelt.`);
    namen.add(feld.name);
    fehler.push(...pruefeTeilschema(feld, `${ort}.${feld.name}`));
  }
  return fehler;
}

function pruefeTeilschema(schema: DatenSchema, ort: string): string[] {
  if (schema.typ === "auswahl" && (!schema.werte || schema.werte.length === 0)) return [`${ort}: Auswahl ohne Werte.`];
  if (schema.typ === "liste" && schema.element) return pruefeTeilschema(schema.element, `${ort}[]`);
  if (schema.typ === "objekt" && schema.felder) return pruefeSchemaDefinition(schema.felder, ort);
  return [];
}
