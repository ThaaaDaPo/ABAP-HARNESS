// Jede Aufgabe hat ihren eigenen Arbeitsordner: <workspace>/aufgaben/<id>. Das gilt für Chats, für
// Agenten, die ein Orchestrator beauftragt, und für jede Aufgabe eines Workflow-Laufs (auch jedes
// Stapel-Element). So schreiben gleichzeitig arbeitende Agenten nie in dieselben Dateien.
//
// Der Ordner ist die Grenze für die Datei-Werkzeuge des Agenten (Copilot, berechtigungen.ts) und kommt
// über den Platzhalter {workspace} an MCP-Server, die ihn brauchen (der ADT-MCP legt dort die
// ausgecheckten Quelltexte und die Änderungssätze für „Rückgängig“ ab). Angehängte Dateien liegen
// darin unter eingaben/.
//
// Wird ein Chat gelöscht, geht sein Arbeitsordner mit (E-104). Ordner, die schon vorher liegen geblieben
// sind, räumt David auf der Seite „Einrichtung“ auf.
import fs from "node:fs";
import path from "node:path";

/** Steht in Argumenten, Umgebung oder Arbeitsordner eines MCP-Servers für den Arbeitsordner der Aufgabe */
export const workspacePlatzhalter = "{workspace}";

/** Ordner, in dem die Arbeitsordner aller Aufgaben liegen */
export function aufgabenOrdner(workspaceOrdner: string): string {
  return path.join(workspaceOrdner, "aufgaben");
}

/** Der Arbeitsordner der Aufgabe; wird angelegt, wenn es ihn noch nicht gibt. */
export function arbeitsordnerDer(workspaceOrdner: string, aufgabeId: string): string {
  const ordner = path.join(aufgabenOrdner(workspaceOrdner), aufgabeId);
  fs.mkdirSync(ordner, { recursive: true });
  return ordner;
}

export function setzeWorkspaceEin(text: string, ordner: string): string {
  return text.split(workspacePlatzhalter).join(ordner);
}

/**
 * Löscht den Arbeitsordner einer Aufgabe mit allem darin (angehängte Dateien, ausgecheckte Quelltexte,
 * Änderungssätze). Unter Windows kann ein Programm eine Datei kurz noch offen halten – dann wird es ein
 * paar Mal versucht; klappt es nicht, bleibt der Ordner liegen und lässt sich später aufräumen.
 */
export function loescheArbeitsordner(workspaceOrdner: string, aufgabeId: string): boolean {
  if (!istAufgabenId(aufgabeId)) return false;
  try {
    fs.rmSync(path.join(aufgabenOrdner(workspaceOrdner), aufgabeId), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    return true;
  } catch (fehler) {
    console.warn(`Arbeitsordner ${aufgabeId} ließ sich nicht löschen: ${(fehler as Error).message}`);
    return false;
  }
}

/** Aufgaben-IDs sind UUIDs – nur solche Ordner fasst das Aufräumen an, nie etwas anderes im Workspace. */
const istAufgabenId = (name: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(name);

function groesse(pfad: string): number {
  const info = fs.lstatSync(pfad);
  if (!info.isDirectory()) return info.size;
  return fs.readdirSync(pfad).reduce((summe, name) => summe + groesse(path.join(pfad, name)), 0);
}

export interface VerwaisteOrdner {
  ids: string[];
  bytes: number;
}

/** Arbeitsordner, zu denen es keine Aufgabe mehr gibt – meist von Chats, die vor dem Aufräumen gelöscht wurden */
export function verwaisteOrdner(workspaceOrdner: string, bekannteIds: Set<string>): VerwaisteOrdner {
  const ordner = aufgabenOrdner(workspaceOrdner);
  if (!fs.existsSync(ordner)) return { ids: [], bytes: 0 };
  const ids = fs
    .readdirSync(ordner, { withFileTypes: true })
    .filter((e) => e.isDirectory() && istAufgabenId(e.name) && !bekannteIds.has(e.name))
    .map((e) => e.name);
  return { ids, bytes: ids.reduce((summe, id) => summe + groesse(path.join(ordner, id)), 0) };
}
