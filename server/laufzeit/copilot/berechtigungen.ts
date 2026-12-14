// Entscheidet vor jeder Aktion des Agenten, ob sie erlaubt ist.
// Grundregel: Dateien nur im Workspace-Ordner, keine Shell, kein Internet.
// MCP-Tools nur, wenn das Tool-Gateway sie erlaubt.
// Das ist technisch erzwungen – der Agent kann es nicht per Prompt umgehen.
import path from "node:path";
import type { PermissionHandler, PermissionRequestResult, SessionHooks } from "@github/copilot-sdk";
import type { ToolAdresse } from "../../gateway/gateway.ts";

/** Das SDK exportiert den Typ des Hooks nicht einzeln, deshalb hier abgeleitet. */
type PreToolUseHandler = NonNullable<SessionHooks["onPreToolUse"]>;

// ---------------------------------------------------------------------------------------------
// Sperre 1: Shell-Werkzeuge
// Copilot führt einfache Befehle wie `dir` teils aus, ohne die Berechtigungsprüfung zu fragen
// (am Firmenrechner beobachtet). Deshalb werden Shell-Werkzeuge doppelt gesperrt:
// gar nicht erst angeboten (shellWerkzeuge) und vor jeder Ausführung abgelehnt (shellSperre).
// ---------------------------------------------------------------------------------------------

/** Eingebaute Shell-Werkzeuge von Copilot. Namen, die es nicht gibt, schaden nicht. */
export const shellWerkzeuge = ["bash", "powershell", "pwsh"].flatMap((name) =>
  [name, `read_${name}`, `write_${name}`, `stop_${name}`, `list_${name}`].map((w) => `builtin:${w}`),
);

/** Erkennt Shell-Werkzeuge am Namen, auch wenn Copilot sie anders nennt als erwartet. */
export function istShellWerkzeug(toolName: string): boolean {
  return /bash|powershell|pwsh|shell|terminal|cmd\.exe/i.test(toolName);
}

/** Läuft vor jedem Werkzeug-Aufruf, unabhängig von der Berechtigungsprüfung. */
export const shellSperre: PreToolUseHandler = async (eingabe) => {
  if (istShellWerkzeug(eingabe.toolName)) {
    return { permissionDecision: "deny", permissionDecisionReason: "Shell-Befehle sind in dieser Umgebung abgeschaltet." };
  }
  return undefined;
};

// ---------------------------------------------------------------------------------------------
// Sperre 2: Berechtigungsprüfung für Dateien, Internet und alles Übrige
// ---------------------------------------------------------------------------------------------

const erlaubt: PermissionRequestResult = { kind: "approve-once" };

function abgelehnt(grund: string): PermissionRequestResult {
  return { kind: "reject", feedback: grund };
}

/** Liegt der Pfad im Ordner (oder ist er der Ordner selbst)? Unter Windows ohne Groß-/Kleinschreibung. */
export function liegtImOrdner(ordner: string, pfad: string): boolean {
  const relativ = path.relative(path.resolve(ordner), path.resolve(ordner, pfad));
  return relativ === "" || (!relativ.startsWith("..") && !path.isAbsolute(relativ));
}

/** Was die Berechtigungsprüfung vom Tool-Gateway braucht. */
export interface GatewayAuskunft {
  darfAusfuehren(adresse: ToolAdresse): boolean;
}

/**
 * Copilot meldet den Tool-Namen hier mal ohne, mal mit Server-Präfix ("anlegen" bzw. "adt-anlegen",
 * am Firmenrechner beim ADT-MCP beobachtet). Das Gateway kennt ihn ohne – sonst passt weder die
 * Freigabe noch die Regel des Tools.
 */
export function ohneServerPraefix(server: string, toolName: string): string {
  const praefix = `${server}-`;
  return toolName.startsWith(praefix) ? toolName.slice(praefix.length) : toolName;
}

/**
 * `leseOrdner`: weitere Ordner, die der Agent nur lesen darf – die Ordner seiner Skills (references/,
 * assets/, scripts/). Schreiben bleibt auf den Workspace-Ordner begrenzt.
 * `vorSchreiben`: bekommt den Pfad, bevor ein erlaubtes Schreiben geschieht (Stand für Vorher/Nachher merken).
 */
export function erstelleBerechtigungsPruefung(
  workspaceOrdner: string,
  gateway: GatewayAuskunft,
  leseOrdner: string[] = [],
  vorSchreiben?: (pfad: string) => void,
): PermissionHandler {
  return (anfrage) => {
    switch (anfrage.kind) {
      case "read": {
        const pfad = anfrage.resolvedPath ?? anfrage.path;
        if (liegtImOrdner(workspaceOrdner, pfad) || leseOrdner.some((ordner) => liegtImOrdner(ordner, pfad))) return erlaubt;
        return abgelehnt(
          leseOrdner.length > 0
            ? `Lesen ist nur im Workspace-Ordner ${workspaceOrdner} und in den Ordnern deiner Skills erlaubt.`
            : `Lesen ist nur im Workspace-Ordner ${workspaceOrdner} erlaubt.`,
        );
      }

      case "write": {
        const pfad = anfrage.resolvedPath ?? anfrage.fileName;
        if (!liegtImOrdner(workspaceOrdner, pfad)) return abgelehnt(`Schreiben ist nur im Workspace-Ordner ${workspaceOrdner} erlaubt.`);
        vorSchreiben?.(path.resolve(workspaceOrdner, pfad));
        return erlaubt;
      }

      case "shell":
        return abgelehnt("Shell-Befehle sind in dieser Umgebung abgeschaltet.");

      case "url":
        return abgelehnt("Internetzugriff ist in dieser Umgebung abgeschaltet.");

      case "mcp": {
        // Zweite Sperre: Das Gateway hat im Hook onPreToolUse schon entschieden (und bei
        // "freigabe" den Vorschlag abgelegt). Hier wird nur noch einmal ohne Nebenwirkung geprüft.
        // Das fängt auch MCP-Server ab, die nicht in der App eingetragen sind.
        const tool = ohneServerPraefix(anfrage.serverName, anfrage.toolName);
        return gateway.darfAusfuehren({ server: anfrage.serverName, tool })
          ? erlaubt
          : abgelehnt(`Das Tool ${anfrage.serverName}-${tool} ist ohne Freigabe nicht erlaubt.`);
      }

      case "custom-tool":
        // Eigene Tools der App (Rückfrage, Plan, Datei bereitstellen …) sind erlaubt.
        return erlaubt;

      default:
        return abgelehnt(`Aktionen der Art "${anfrage.kind}" sind nicht erlaubt.`);
    }
  };
}
