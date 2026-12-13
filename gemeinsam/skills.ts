// Was Server und Oberfläche über Skills gleich wissen müssen.

/** Die Ordner, die der Standard für Skills vorsieht – die Seite Instructions & Skills zeigt sie immer an */
export const standardOrdner = ["scripts", "references", "assets"];

/** Skripte, die skript_ausfuehren startet: Node und PowerShell */
export const skriptEndungen = [".js", ".mjs", ".ps1"];

/** Unter diesem Schlüssel steht die Regel für skript_ausfuehren (kein MCP-Server darf so heißen) */
export const skriptServer = "skills";
export const skriptTool = "skript_ausfuehren";

/** Ist die Datei (Pfad im Skill) ein Skript, das skript_ausfuehren starten kann? */
export function istSkript(datei: string): boolean {
  const klein = datei.toLowerCase();
  return klein.startsWith("scripts/") && skriptEndungen.some((endung) => klein.endsWith(endung));
}
