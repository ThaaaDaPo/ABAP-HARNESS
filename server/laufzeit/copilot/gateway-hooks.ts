// Verbindet das Tool-Gateway mit den Hooks des Copilot SDK.
// Lehre aus Schritt 1: Regeln im Hook onPreToolUse durchsetzen, denn nicht jeder Aufruf
// läuft über die Berechtigungsprüfung. Die Berechtigungsprüfung (berechtigungen.ts) sperrt
// zusätzlich und unabhängig davon alles, was das Gateway nicht erlaubt.
import type { SessionHooks } from "@github/copilot-sdk";
import type { ToolGateway } from "../../gateway/gateway.ts";
import { shellSperre } from "./berechtigungen.ts";

type Hooks = Required<Pick<SessionHooks, "onPreToolUse" | "onPostToolUse">>;

/** Eingebaute Datei-Werkzeuge von Copilot, die schreiben (create, edit, str_replace_editor, apply_patch …) */
const schreibWerkzeug = /create|edit|write|str_replace|apply_patch/i;

export function erstelleGatewayHooks(gateway: ToolGateway, vorSchreiben?: (pfad: string) => void): Hooks {
  return {
    onPreToolUse: async (eingabe, aufruf) => {
      const shell = await shellSperre(eingabe, aufruf);
      if (shell) return shell;

      // Kein MCP-Tool eines eingetragenen Servers: eingebautes Werkzeug, dafür ist die
      // Berechtigungsprüfung zuständig (Dateien nur im Workspace usw.).
      const adresse = gateway.zerlege(eingabe.toolName);
      if (!adresse) {
        // Zusätzlich zur Berechtigungsprüfung: Stand vor dem Schreiben merken, falls Copilot dort nicht fragt.
        // Doppelt schadet nicht – gemerkt wird nur der erste Stand je Datei.
        const pfad = (eingabe.toolArgs as { path?: unknown } | null)?.path;
        if (vorSchreiben && schreibWerkzeug.test(eingabe.toolName) && typeof pfad === "string" && pfad) vorSchreiben(pfad);
        return undefined;
      }

      // Bei "freigabe" wartet dieser Aufruf im Chat, bis David entschieden hat (E-54).
      const entscheidung = await gateway.vorAufruf(adresse, eingabe.toolArgs, eingabe.toolCallId);
      if (!entscheidung.ausfuehren) {
        return { permissionDecision: "deny", permissionDecisionReason: entscheidung.grund };
      }
      // Bewusst nicht "allow": Die Berechtigungsprüfung soll trotzdem noch gefragt werden.
      return undefined;
    },

    // Läuft nur nach erfolgreichen Aufrufen. Bei Regel "melden" entsteht hier der Postfach-Eintrag.
    onPostToolUse: async (eingabe) => {
      const adresse = gateway.zerlege(eingabe.toolName);
      if (adresse) gateway.nachAufruf(adresse, eingabe.toolArgs, eingabe.toolResult?.textResultForLlm ?? "", eingabe.toolCallId);
      return undefined;
    },
  };
}
