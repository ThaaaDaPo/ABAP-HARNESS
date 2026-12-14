// Echte Laufzeit über das GitHub Copilot SDK.
// Kann auf dem Privatrechner nicht getestet werden (kein Copilot erlaubt) – Vorlage war das
// Prüfpaket (pruefpaket/src/schritte-copilot.js), das auf dem Firmenrechner erfolgreich lief.
import path from "node:path";
import {
  CopilotClient,
  defineTool,
  type CopilotSession,
  type MCPServerConfig,
  type ModelInfo,
  type SessionConfig,
  type Tool,
} from "@github/copilot-sdk";
import type { ModellInfo } from "../../../gemeinsam/typen.ts";
import { laufzeitName } from "../../gateway/gateway.ts";
import { startAngaben } from "../../mcp/mcp-dienst.ts";
import type { AgentenLaufzeit, AgentenSitzung, EreignisEmpfaenger, SitzungsEinstellungen } from "../laufzeit.ts";
import { erstelleBerechtigungsPruefung, liegtImOrdner, shellWerkzeuge } from "./berechtigungen.ts";
import { uebersetze } from "./ereignisse-uebersetzen.ts";
import { erstelleGatewayHooks } from "./gateway-hooks.ts";
import { modellPreise, type PreisEinheit } from "./modell-preise.ts";

// Steht immer im Auftrag. Ohne diesen Hinweis probiert der Agent gesperrte Wege mehrfach aus
// (am Firmenrechner beobachtet: fünf Versuche für `dir`) und verbraucht dabei Credits.
// Freigaben und Rückfragen warten im Aufruf auf David (E-54) – im Chat wie im Workflow.
const umgebungsRegeln = [
  "Regeln dieser Umgebung:",
  "- Shell-Befehle und Internetzugriff sind technisch gesperrt. Versuche sie nicht und suche keine Umwege. " +
    "Skripte aus deinen Skills startest du mit skript_ausfuehren, wenn du dieses Werkzeug hast.",
  "- Dateien kannst du nur im Arbeitsverzeichnis lesen und schreiben. Die Ordner deiner Skills (references/, assets/, scripts/) darfst du lesen.",
  "- Manche Tool-Aufrufe brauchen eine Freigabe durch den Nutzer. Der Aufruf wartet dann, bis er entschieden hat – das ist normal. " +
    "Kündige ihn nicht vorher an und frag nicht zusätzlich um Erlaubnis. Wünscht der Nutzer Änderungen, bekommst du sie als " +
    "Ergebnis und rufst das Tool angepasst erneut auf. Hat er abgelehnt, mach ohne diesen Schritt weiter und sag am Ende, was fehlt. " +
    "Ist die Aufgabe mit dem freigegebenen Aufruf erledigt, genügt ein kurzer Satz.",
  // E-47: nur bei wirklich wichtigen Fragen, aber nicht so selten, dass das Ergebnis leidet.
  "- Rückfragen: Fehlt dir eine Information oder Entscheidung, die das Ergebnis wesentlich verändert und die du nicht " +
    "selbst klären kannst, rufe rueckfrage_stellen auf – es liefert dir die Antwort des Nutzers. " +
    "Bündle mehrere Fragen in einer Rückfrage. Für Kleinigkeiten triff eine begründete Annahme und nenne sie im Ergebnis. " +
    "Rate aber nicht, wenn das Ergebnis an der Frage hängt – lieber einmal fragen als eine falsche Lösung abliefern.",
  "- Wird eine Aktion abgelehnt, nimm das hin und sage dem Nutzer, was du nicht tun konntest.",
  "- Soll der Nutzer eine Datei bekommen, lege sie im Arbeitsverzeichnis an und stelle sie mit datei_bereitstellen bereit. " +
    "Word-Dokumente erzeugst du mit word_erstellen (aus Markdown), Excel-Dateien mit excel_erstellen – beide stellen die Datei selbst bereit. " +
    "Bei Aufgaben mit mehreren Schritten zeige deinen Plan mit plan_setzen und hake ab, was erledigt ist.",
].join("\n");

/**
 * Die eingetragenen MCP-Server in der Form, die Copilot erwartet. Copilot startet sie selbst bzw.
 * verbindet sich mit ihnen (HTTP/SSE). {workspace} wird zum Arbeitsordner dieser Aufgabe.
 */
function mcpKonfiguration(einstellungen: SitzungsEinstellungen): Record<string, MCPServerConfig> {
  const konfiguration: Record<string, MCPServerConfig> = {};
  for (const server of einstellungen.mcpServer) {
    const start = startAngaben(server, einstellungen.workspaceOrdner);
    if (start.art !== "stdio") {
      konfiguration[server.schluessel] = {
        type: start.art,
        url: start.url,
        ...(Object.keys(start.kopfzeilen).length > 0 ? { headers: start.kopfzeilen } : {}),
        tools: ["*"],
      };
      continue;
    }
    konfiguration[server.schluessel] = {
      type: "stdio",
      command: start.befehl,
      args: start.argumente,
      // Nur mitgeben, wenn etwas eingetragen ist. Ob Copilot die eigene Umgebung (PATH usw.)
      // dann ergänzt oder ersetzt, ist am Firmenrechner noch zu prüfen.
      ...(Object.keys(start.umgebung).length > 0 ? { env: start.umgebung } : {}),
      workingDirectory: start.arbeitsordner,
      tools: ["*"],
    };
  }
  return konfiguration;
}

/** Die eigenen Tools der App (Postfach) in der Form des SDK. */
function plattformTools(einstellungen: SitzungsEinstellungen): Tool<any>[] {
  return einstellungen.plattformTools.map((tool) =>
    defineTool(tool.name, {
      description: tool.beschreibung,
      parameters: tool.parameter,
      handler: async (argumente) => tool.fuehreAus(argumente),
      // Immer anbieten, nicht erst über die Tool-Suche: Der Agent soll sie ohne Umweg kennen.
      defer: "never",
    }),
  );
}

/**
 * Voice Agent: Modell, Auftrag und nur seine eigenen Werkzeuge (an den Agenten des Chats übergeben, Stand,
 * entscheiden – E-112), keine eingebauten. Dateizugriffe lehnt die Berechtigungsprüfung trotzdem ab.
 */
function gespraechsKonfiguration(einstellungen: SitzungsEinstellungen): SessionConfig {
  const eigene = plattformTools(einstellungen);
  return {
    ...(einstellungen.modell ? { model: einstellungen.modell } : {}),
    ...(einstellungen.denkaufwand ? { reasoningEffort: einstellungen.denkaufwand } : {}),
    contextTier: einstellungen.kontext === "lang" ? "long_context" : "default",
    workingDirectory: einstellungen.workspaceOrdner,
    systemMessage: { mode: "replace", content: einstellungen.auftrag },
    streaming: true,
    tools: eigene,
    // Nur die eigenen Werkzeuge freischalten – keine eingebauten (Dateien, Suche …). Leere Liste = gar keine.
    availableTools: eigene.map((t) => t.name),
    onPermissionRequest: erstelleBerechtigungsPruefung(einstellungen.workspaceOrdner, einstellungen.gateway),
  };
}

function sitzungsKonfiguration(einstellungen: SitzungsEinstellungen): SessionConfig {
  if (einstellungen.nurGespraech) return gespraechsKonfiguration(einstellungen);
  const { gateway } = einstellungen;
  // Verbotene Tools gar nicht erst anbieten; abgelehnt werden sie trotzdem, falls doch aufgerufen.
  const verboten = gateway.verboteneTools(einstellungen.mcpServer).map((adresse) => `mcp:${laufzeitName(adresse)}`);
  return {
    // Ohne Modell wählt Copilot automatisch (so am Firmenrechner erprobt). Offen: ob ein fortgesetzter
    // Chat nach dem Zurückstellen auf „automatisch“ beim zuletzt gewählten Modell bleibt.
    ...(einstellungen.modell ? { model: einstellungen.modell } : {}),
    ...(einstellungen.denkaufwand ? { reasoningEffort: einstellungen.denkaufwand } : {}),
    // "default" ausdrücklich (laut SDK erlaubt), damit ein Chat beim Zurückstellen nicht lang bleibt.
    contextTier: einstellungen.kontext === "lang" ? "long_context" : "default",
    workingDirectory: einstellungen.workspaceOrdner,
    systemMessage: { mode: "append", content: `${einstellungen.auftrag}\n\n${umgebungsRegeln}` },
    streaming: true,
    tools: plattformTools(einstellungen),
    mcpServers: mcpKonfiguration(einstellungen),
    // Skills aus dem Instructions-Ordner; was dem Agenten nicht zugeordnet ist, wird abgeschaltet.
    // Ob Copilot das genau so umsetzt, ist am Firmenrechner zu prüfen.
    ...(einstellungen.skillOrdner.length > 0
      ? { skillDirectories: einstellungen.skillOrdner, disabledSkills: einstellungen.abgeschalteteSkills }
      : {}),
    excludedTools: [...shellWerkzeuge, ...verboten],
    hooks: erstelleGatewayHooks(gateway, (pfad) => {
      // Relativ gemeinte Pfade beziehen sich auf den Arbeitsordner; außerhalb lehnt die Berechtigungsprüfung ab
      const absolut = path.resolve(einstellungen.workspaceOrdner, pfad);
      if (liegtImOrdner(einstellungen.workspaceOrdner, absolut)) einstellungen.vorSchreiben?.(absolut);
    }),
    onPermissionRequest: erstelleBerechtigungsPruefung(einstellungen.workspaceOrdner, gateway, einstellungen.skillLeseOrdner, einstellungen.vorSchreiben),
  };
}

class CopilotSitzung implements AgentenSitzung {
  readonly id: string;
  private sitzung: CopilotSession;
  private empfaenger: EreignisEmpfaenger;
  private abmelden: () => void;
  /** Hat die Laufzeit schon einen Titel gemeldet (session.title_changed)? */
  private titelGesehen = false;

  constructor(sitzung: CopilotSession, empfaenger: EreignisEmpfaenger) {
    this.id = sitzung.sessionId;
    this.sitzung = sitzung;
    this.empfaenger = empfaenger;
    this.abmelden = sitzung.on((sdkEreignis) => {
      if (sdkEreignis.type === "session.title_changed") this.titelGesehen = true;
      for (const ereignis of uebersetze(sdkEreignis)) empfaenger(ereignis);
    });
  }

  async sende(text: string, bilder: string[] = []): Promise<void> {
    // Fertig ist der Agent, wenn die Sitzung "idle" meldet. Kein Zeitlimit, denn Aufgaben
    // dürfen lange dauern; abbrechen geht über abbrechen().
    const fertig = new Promise<void>((erledigt) => {
      const weg = this.sitzung.on("session.idle", () => {
        weg();
        erledigt();
      });
    });
    // Bilder als Datei-Anhang: Die Laufzeit liest sie selbst von der Platte (SDK-README, „Image Support“).
    const attachments = bilder.map((pfad) => ({ type: "file" as const, path: pfad, displayName: path.basename(pfad) }));
    await this.sitzung.send({ prompt: text, ...(attachments.length > 0 ? { attachments } : {}) });
    await fertig;
    if (!this.titelGesehen) void this.frageTitel();
  }

  /**
   * Rückfalls-Weg, falls das Ereignis session.title_changed ausbleibt: den Namen der Sitzung erfragen
   * (session.rpc.name, im SDK noch „experimental“). Klappt das nicht, bleibt der vorläufige Titel.
   */
  private async frageTitel(): Promise<void> {
    try {
      const { name } = await this.sitzung.rpc.name.get();
      if (!name?.trim() || this.titelGesehen) return;
      this.titelGesehen = true;
      this.empfaenger({ art: "titel", titel: name });
    } catch {
      // ältere Laufzeit ohne name.get – der vorläufige Titel bleibt
    }
  }

  async abbrechen(): Promise<void> {
    await this.sitzung.abort();
  }

  async trennen(): Promise<void> {
    this.abmelden();
    await this.sitzung.disconnect();
  }
}

export class CopilotLaufzeit implements AgentenLaufzeit {
  readonly name = "copilot";
  private client: CopilotClient | null = null;

  /** Startet Copilot beim ersten Bedarf und prüft die Anmeldung. */
  private async holeClient(): Promise<CopilotClient> {
    if (this.client) return this.client;
    const client = new CopilotClient({ logLevel: "error" });
    await client.start();
    const anmeldung = await client.getAuthStatus();
    if (!anmeldung.isAuthenticated) {
      await client.stop();
      throw new Error(
        "Copilot ist nicht angemeldet. Bitte in einem Terminal `npx @github/copilot` starten, dort `/login` ausführen und die App neu starten.",
      );
    }
    this.client = client;
    return client;
  }

  async starte(einstellungen: SitzungsEinstellungen, empfaenger: EreignisEmpfaenger): Promise<AgentenSitzung> {
    const client = await this.holeClient();
    const sitzung = await client.createSession(sitzungsKonfiguration(einstellungen));
    return new CopilotSitzung(sitzung, empfaenger);
  }

  async setzeFort(sitzungId: string, einstellungen: SitzungsEinstellungen, empfaenger: EreignisEmpfaenger): Promise<AgentenSitzung> {
    const client = await this.holeClient();
    const sitzung = await client.resumeSession(sitzungId, sitzungsKonfiguration(einstellungen));
    return new CopilotSitzung(sitzung, empfaenger);
  }

  async loescheSitzung(sitzungId: string): Promise<void> {
    const client = await this.holeClient();
    // Gibt es die Sitzung nicht (mehr), ist das Ziel auch erreicht.
    await client.deleteSession(sitzungId).catch(() => {});
  }

  async modelle(): Promise<ModellInfo[]> {
    const client = await this.holeClient();
    const liste = await client.listModels();
    // Die Einheit der Preise steht nicht am Modell. Kennt die Laufzeit die Abfrage nicht (sie ist
    // im SDK „experimental“), fehlen nur die Preise in der Auswahl.
    const einheiten = new Map<string, PreisEinheit>();
    try {
      for (const e of (await client.rpc.models.listTokenPriceUnits()).units) einheiten.set(e.modelId, e.unit);
    } catch {
      // ohne Preise weiter
    }
    return liste.filter((m) => m.policy?.state !== "disabled").map((m) => alsModellInfo(m, einheiten.get(m.id)));
  }

  async anmeldung(): Promise<{ angemeldet: boolean | null; text: string }> {
    try {
      const status = await (await this.holeClient()).getAuthStatus();
      return { angemeldet: true, text: `Angemeldet${status.login ? ` als ${status.login}` : ""}${status.host ? ` (${status.host})` : ""}.` };
    } catch (fehler) {
      return { angemeldet: false, text: (fehler as Error).message };
    }
  }

  async beenden(): Promise<void> {
    await this.client?.stop();
    this.client = null;
  }
}

/**
 * Größe der Context Windows. Das SDK nennt je Stufe das Budget für den Prompt; das ganze Fenster
 * ist dieses Budget plus die maximale Ausgabe. Fehlen die Angaben, gilt die allgemeine Obergrenze.
 * Modelle mit langem Kontext haben dafür eigene Angaben (tokenPrices.longContext).
 */
function kontextGroessen(modell: ModelInfo): Pick<ModellInfo, "kontextStandard" | "langerKontext" | "kontextLang"> {
  const preise = modell.billing?.tokenPrices;
  const ausgabe = modell.capabilities?.limits?.max_output_tokens ?? 0;
  const fenster = (prompt: number | undefined) => (prompt ? prompt + ausgabe : null);
  return {
    kontextStandard: fenster(preise?.maxPromptTokens) ?? modell.capabilities?.limits?.max_context_window_tokens ?? null,
    langerKontext: !!preise?.longContext,
    kontextLang: fenster(preise?.longContext?.maxPromptTokens),
  };
}

function alsModellInfo(modell: ModelInfo, einheit: PreisEinheit | undefined): ModellInfo {
  return {
    id: modell.id,
    name: modell.name,
    denkStufen: modell.supportedReasoningEfforts ?? [],
    standardDenkStufe: modell.defaultReasoningEffort ?? null,
    ...kontextGroessen(modell),
    multiplikator: modell.billing?.multiplier ?? null,
    ...modellPreise(modell, einheit),
  };
}
