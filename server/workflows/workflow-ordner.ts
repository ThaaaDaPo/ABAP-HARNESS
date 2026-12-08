// Der Workflow-Ordner: je Workflow eine Datei <kennung>.workflow.json (E-66). Die Dateien sind die
// Wahrheit – die App liest sie bei Bedarf neu, wer sie außerhalb ändert, sieht das in der App. So lassen
// sich Workflows per ZIP mitnehmen.
//
// Dateien aus früheren Versionen (Schrittliste, Builder mit Tool-Bausteinen) werden nie überschrieben
// oder umgebaut: Sie erscheinen in der Liste als „nicht kompatibel“, bis David sie löscht.
// (tool-bausteine.json aus dem Builder mit Tool-Bausteinen bleibt ebenfalls unangetastet liegen.)
import fs from "node:fs";
import path from "node:path";
import { AufbauFehler, InkompatibelFehler, leererWorkflow, normalisiere } from "../../gemeinsam/workflow/pruefen.ts";
import type { WorkflowDefinition } from "../../gemeinsam/workflow/typen.ts";
import { Fehler } from "../fehler.ts";

const endung = ".workflow.json";
const kennungMuster = /^[a-z0-9][a-z0-9-]{0,59}$/;
/** Merker: Die Beispiele wurden schon einmal angelegt (gelöscht bleibt gelöscht). */
const beispielMerker = ".beispiele-v3";

export interface GelesenerWorkflow {
  id: string;
  definition: WorkflowDefinition | null;
  fehler: string | null;
  /** Aus einer früheren Version – bleibt liegen, lässt sich aber nicht öffnen oder ausführen */
  inkompatibel: boolean;
}

function datei(ordner: string, id: string): string {
  if (!kennungMuster.test(id)) throw new Fehler(400, `Ungültige Workflow-Kennung „${id}“.`);
  return path.join(ordner, `${id}${endung}`);
}

/** Legt den Ordner an und – einmalig – die Beispiel-Workflows. Vorhandene Dateien bleiben unberührt. */
export function richteOrdnerEin(ordner: string, beispiele: { id: string; definition: WorkflowDefinition }[]): void {
  fs.mkdirSync(ordner, { recursive: true });
  const merker = path.join(ordner, beispielMerker);
  if (fs.existsSync(merker)) return;
  for (const { id, definition } of beispiele) {
    if (!fs.existsSync(datei(ordner, id))) fs.writeFileSync(datei(ordner, id), JSON.stringify(definition, null, 2) + "\n", "utf8");
  }
  fs.writeFileSync(merker, "Die Beispiel-Workflows wurden angelegt. Diese Datei verhindert, dass sie nach dem Löschen wiederkommen.\n", "utf8");
}

/** Alle Workflows, nach Name sortiert. Kaputte Dateien erscheinen mit Fehler, statt die Liste zu verhindern. */
export function listeWorkflows(ordner: string): GelesenerWorkflow[] {
  if (!fs.existsSync(ordner)) return [];
  return fs
    .readdirSync(ordner)
    .filter((name) => name.endsWith(endung) && kennungMuster.test(name.slice(0, -endung.length)))
    .map((name) => {
      const id = name.slice(0, -endung.length);
      try {
        return { id, definition: leseWorkflow(ordner, id), fehler: null, inkompatibel: false };
      } catch (f) {
        return { id, definition: null, fehler: (f as Error).message, inkompatibel: f instanceof InkompatibleDatei };
      }
    })
    .sort((a, b) => (a.definition?.name ?? a.id).localeCompare(b.definition?.name ?? b.id, "de"));
}

export function gibtEs(ordner: string, id: string): boolean {
  return fs.existsSync(datei(ordner, id));
}

/** Liest und prüft den Aufbau. Ob der Workflow lauffähig ist, sagt pruefeWorkflow. */
export function leseWorkflow(ordner: string, id: string): WorkflowDefinition {
  const pfad = datei(ordner, id);
  if (!fs.existsSync(pfad)) throw new Fehler(404, `Den Workflow ${id} gibt es nicht.`);
  let roh: unknown;
  try {
    roh = JSON.parse(fs.readFileSync(pfad, "utf8"));
  } catch (f) {
    throw new Fehler(400, `${id}${endung} ist kein gültiges JSON: ${(f as Error).message}`);
  }
  return alsDefinition(roh);
}

/** Datei aus einer früheren Version (409) */
export class InkompatibleDatei extends Fehler {}

/** Aufbau prüfen; Aufbaufehler werden zu 400, alte Formate zu 409. */
export function alsDefinition(roh: unknown): WorkflowDefinition {
  try {
    return normalisiere(roh);
  } catch (f) {
    if (f instanceof AufbauFehler) throw new Fehler(400, f.message);
    if (f instanceof InkompatibelFehler) throw new InkompatibleDatei(409, f.message);
    throw f;
  }
}

/** Liegt unter der Kennung eine Datei aus einer früheren Version? Die wird nie überschrieben. */
function istInkompatibel(pfad: string): boolean {
  try {
    normalisiere(JSON.parse(fs.readFileSync(pfad, "utf8")));
    return false;
  } catch (f) {
    return f instanceof InkompatibelFehler;
  }
}

/**
 * Speichert, auch wenn der Workflow noch nicht lauffähig ist (wie in n8n: halbfertig speichern geht,
 * starten erst, wenn die Prüfung keine Fehler meldet). Gibt die gespeicherte Definition zurück.
 */
export function speichereWorkflow(ordner: string, id: string, roh: unknown): WorkflowDefinition {
  const definition = alsDefinition(roh);
  if (!definition.name) throw new Fehler(400, "Der Workflow braucht einen Namen.");
  const ziel = datei(ordner, id);
  if (fs.existsSync(ziel) && istInkompatibel(ziel)) throw new Fehler(409, `${id}${endung} stammt aus einer früheren Version und wird nicht überschrieben. Bitte unter neuem Namen anlegen.`);
  // Erst in eine Zwischendatei, dann umbenennen: Ein Absturz hinterlässt keine halbe Datei.
  fs.writeFileSync(`${ziel}.tmp`, JSON.stringify(definition, null, 2) + "\n", "utf8");
  fs.renameSync(`${ziel}.tmp`, ziel);
  return definition;
}

export function loescheWorkflow(ordner: string, id: string): void {
  const pfad = datei(ordner, id);
  if (!fs.existsSync(pfad)) throw new Fehler(404, `Den Workflow ${id} gibt es nicht.`);
  fs.unlinkSync(pfad);
}

/** Kennung aus dem Namen: klein, ohne Umlaute, Bindestriche statt Leerzeichen; bei Bedarf mit Zähler. */
export function neueKennung(ordner: string, name: string): string {
  const basis =
    name
      .toLowerCase()
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "workflow";
  let kennung = basis;
  for (let zaehler = 2; gibtEs(ordner, kennung); zaehler++) kennung = `${basis}-${zaehler}`;
  return kennung;
}

/** Neuer Workflow mit nur dem Start; `vorlage` z. B. beim Duplizieren. */
export function legeNeuenAn(ordner: string, name: string, vorlage?: WorkflowDefinition): string {
  const kennung = neueKennung(ordner, name);
  speichereWorkflow(ordner, kennung, vorlage ? { ...vorlage, name } : leererWorkflow(name));
  return kennung;
}
