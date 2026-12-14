// Die Agenten-Laufzeit ist austauschbar: echtes Copilot oder Simulation (Drehbuch).
// Der Rest der App kennt nur diese Schnittstelle und weiß nicht, welche gerade läuft.
import type { Ereignis, ModellInfo, ModellWahl } from "../../gemeinsam/typen.ts";
import type { EingetragenerServer } from "../mcp/server-liste.ts";
import type { Einstellungen } from "../einstellungen.ts";
import type { ToolGateway } from "../gateway/gateway.ts";
import type { McpAufrufer } from "../mcp/mcp-aufrufer.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";

export interface SitzungsEinstellungen {
  /** Name des Agenten, nur zur Anzeige (Simulation) */
  agentName: string;
  /** Systemprompt: Auftrag des Agenten, dahinter die zugeordneten Instructions. */
  auftrag: string;
  /** Leer = automatische Auswahl. */
  modell: string;
  /** Thinking Effort; leer = Standard des Modells */
  denkaufwand: string;
  kontext: ModellWahl["kontext"];
  workspaceOrdner: string;
  /** Die MCP-Server, die der Agent benutzen kann. */
  mcpServer: EingetragenerServer[];
  /** Entscheidet bei jedem MCP-Aufruf nach den eingestellten Regeln. Muss jede Laufzeit fragen. */
  gateway: ToolGateway;
  /** Eigene Tools der App (Rückfrage stellen, auf Freigabe warten). */
  plattformTools: PlattformTool[];
  /** Ordner, in denen Skill-Ordner (mit SKILL.md) liegen */
  skillOrdner: string[];
  /** Namen der Skills, die dieser Agent nicht benutzen soll (nicht zugeordnet) */
  abgeschalteteSkills: string[];
  /** Die Ordner der zugeordneten Skills: Der Agent darf sie lesen, aber nicht darin schreiben */
  skillLeseOrdner: string[];
  /**
   * Voice Agent: nur reden. Keine Tools, keine MCP-Server, keine Skills; der Auftrag ersetzt den
   * Systemprompt von Copilot ganz (kürzer = schnellere Antwort, und er ist aufs Programmieren ausgelegt).
   */
  nurGespraech?: boolean;
  /**
   * Läuft, bevor der Agent mit seinen Datei-Werkzeugen eine Datei schreibt (absoluter Pfad). Die App merkt
   * sich dann den Stand davor – für Vorher/Nachher in der Spalte rechts im Chat. Muss gleich zurückkehren.
   */
  vorSchreiben?: (pfad: string) => void;
}

/** Bekommt jedes Ereignis der Sitzung, sobald es passiert. */
export type EreignisEmpfaenger = (ereignis: Ereignis) => void;

export interface AgentenSitzung {
  /** Damit lässt sich die Sitzung später fortsetzen. */
  readonly id: string;
  /**
   * Schickt eine Nachricht und kehrt zurück, wenn der Agent fertig ist. `bilder`: absolute Pfade von
   * Bildern (PNG, JPEG, GIF, WebP), die als Bild ans Modell gehen.
   */
  sende(text: string, bilder?: string[]): Promise<void>;
  abbrechen(): Promise<void>;
  /** Gibt die Sitzung im Speicher frei. Sie bleibt gespeichert und kann fortgesetzt werden. */
  trennen(): Promise<void>;
}

export interface AgentenLaufzeit {
  readonly name: "simulation" | "copilot";
  starte(einstellungen: SitzungsEinstellungen, empfaenger: EreignisEmpfaenger): Promise<AgentenSitzung>;
  setzeFort(sitzungId: string, einstellungen: SitzungsEinstellungen, empfaenger: EreignisEmpfaenger): Promise<AgentenSitzung>;
  /** Löscht die gespeicherte Sitzung endgültig (Chat gelöscht). */
  loescheSitzung(sitzungId: string): Promise<void>;
  /** Die Modelle, die zur Wahl stehen. Kann leer sein (dann nur automatische Auswahl). */
  modelle(): Promise<ModellInfo[]>;
  /** Für die Einrichtungsseite: Ist die Laufzeit angemeldet? null = nicht nötig (Simulation). */
  anmeldung(): Promise<{ angemeldet: boolean | null; text: string }>;
  beenden(): Promise<void>;
}

export async function erstelleLaufzeit(einstellungen: Einstellungen, aufrufer: McpAufrufer): Promise<AgentenLaufzeit> {
  // Copilot wird nur geladen, wenn es gebraucht wird.
  if (einstellungen.modus === "copilot") {
    const { CopilotLaufzeit } = await import("./copilot/copilot.ts");
    return new CopilotLaufzeit();
  }
  const { SimulationsLaufzeit } = await import("./simulation/simulation.ts");
  return new SimulationsLaufzeit(aufrufer);
}
