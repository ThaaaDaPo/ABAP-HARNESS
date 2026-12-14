// Simulierte Laufzeit: spielt das Drehbuch ab statt ein echtes Modell zu fragen.
// Damit lässt sich die ganze App ohne Copilot entwickeln und testen.
// Tool-Aufrufe aus dem Drehbuch gehen wie bei Copilot durch das Tool-Gateway und werden,
// wenn es sie erlaubt, wirklich beim eingetragenen MCP-Server ausgeführt. Die Plattform-Tools
// (Rückfrage, auf Freigabe warten) laufen ebenfalls echt.
// Workflows: Bietet die Sitzung ergebnis_melden an und ruft das Drehbuch es nicht auf, meldet die
// Simulation am Ende selbst ein Beispielergebnis. Bietet sie agent_beauftragen an (Orchestrator),
// beauftragt die Simulation jeden verfügbaren Agenten einmal. So laufen Workflows auch ohne Copilot durch.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { ModellAufrufVerbrauch, ModellInfo } from "../../../gemeinsam/typen.ts";
import type { McpAufrufer } from "../../mcp/mcp-aufrufer.ts";
import type { AgentenLaufzeit, AgentenSitzung, EreignisEmpfaenger, SitzungsEinstellungen } from "../laufzeit.ts";
import { liegtImOrdner } from "../copilot/berechtigungen.ts";
import { findeSchritte, type DrehbuchSchritt } from "./drehbuch.ts";

const pause = (ms: number) => new Promise((fertig) => setTimeout(fertig, ms));

type ToolSchritt = Extract<DrehbuchSchritt, { tool: string }>;

/** Zwei Modelle zum Ausprobieren der Modellwahl: eins ohne, eins mit Einstellmöglichkeiten. */
const simulierteModelle: ModellInfo[] = [
  {
    id: "sim-schnell",
    name: "Simulation schnell",
    denkStufen: [],
    standardDenkStufe: null,
    kontextStandard: 128000,
    langerKontext: false,
    kontextLang: null,
    multiplikator: 0,
    // Erfunden, damit die Preisanzeige in der Modellauswahl etwas zu zeigen hat
    preise: { eingabe: 0.1, ausgabe: 0.4, cacheLesen: 0.025, cacheSchreiben: null },
    preiseLang: null,
  },
  {
    id: "sim-gruendlich",
    name: "Simulation gründlich",
    denkStufen: ["low", "medium", "high"],
    standardDenkStufe: "medium",
    kontextStandard: 200000,
    langerKontext: true,
    kontextLang: 1000000,
    multiplikator: 1,
    preise: { eingabe: 3, ausgabe: 15, cacheLesen: 0.3, cacheSchreiben: 3.75 },
    preiseLang: { eingabe: 6, ausgabe: 22.5, cacheLesen: 0.6, cacheSchreiben: 7.5 },
  },
];

/**
 * Erfundene, aber plausible Zahlen, damit die Verbrauchsanzeige etwas zu zeigen hat: grob vier
 * Zeichen je Token; die Kosten richten sich nach dem Kostenfaktor des Modells (automatisch = 1).
 */
function erfundenerVerbrauch(modell: string, zeichenEin: number, zeichenAus: number): ModellAufrufVerbrauch {
  const eingabeTokens = 900 + Math.round(zeichenEin / 4);
  const ausgabeTokens = 20 + Math.round(zeichenAus / 4);
  const faktor = simulierteModelle.find((m) => m.id === modell)?.multiplikator ?? 1;
  return {
    modell,
    eingabeTokens,
    ausgabeTokens,
    cacheTokens: Math.round(eingabeTokens * 0.6),
    nanoAiu: Math.round((eingabeTokens + 4 * ausgabeTokens) * 10_000 * faktor),
    kostenfaktor: faktor,
  };
}

class SimulationsSitzung implements AgentenSitzung {
  readonly id: string;
  private einstellungen: SitzungsEinstellungen;
  private empfaenger: EreignisEmpfaenger;
  private aufrufer: McpAufrufer;
  private abgebrochen = false;
  /** Hat das Drehbuch in diesem Lauf schon ergebnis_melden bzw. agent_beauftragen aufgerufen? */
  private ergebnisGemeldet = false;
  private auftragErteilt = false;
  /** Wie Copilot: Eine neue Sitzung bekommt nach der ersten Nachricht einen Titel */
  private titelOffen: boolean;
  /** Erfundener Füllstand des Context Windows (Tokens) */
  private kontext = 9_000;

  constructor(id: string, einstellungen: SitzungsEinstellungen, empfaenger: EreignisEmpfaenger, aufrufer: McpAufrufer, neu: boolean) {
    this.id = id;
    this.einstellungen = einstellungen;
    this.empfaenger = empfaenger;
    this.aufrufer = aufrufer;
    this.titelOffen = neu;
  }

  async sende(text: string, bilder: string[] = []): Promise<void> {
    this.abgebrochen = false;
    this.ergebnisGemeldet = false;
    this.auftragErteilt = false;
    const modell = this.einstellungen.modell || "sim-automatisch";
    this.empfaenger({ art: "modell", modell });
    // Angehängte Dateien: kurz bestätigen, was angekommen ist; das Drehbuch richtet sich nur nach der Nachricht selbst
    const [nachricht, anhang] = text.split(/\n\n(?=## Angehängte Dateien\n)/);
    let geschrieben = anhang ? await this.bestaetigeDateien(anhang, bilder) : 0;
    geschrieben += this.einstellungen.nurGespraech ? await this.antworteImGespraech(nachricht) : await this.spiele(nachricht);
    geschrieben += await this.beauftrageAgenten(text);
    await this.meldeBeispielergebnis(text);
    const verbrauch = erfundenerVerbrauch(modell, this.einstellungen.auftrag.length + text.length, geschrieben);
    this.empfaenger({ art: "verbrauch", ...verbrauch });
    // Wie session.usage_info: Der Kontext wächst mit jeder Nachricht
    this.kontext += verbrauch.eingabeTokens + verbrauch.ausgabeTokens;
    this.empfaenger({ art: "kontext", aktuell: this.kontext, grenze: 128_000 });
    this.meldeTitel(nachricht);
  }

  /** Spielt session.title_changed nach: ein kurzer Titel aus den tragenden Wörtern der ersten Nachricht. */
  private meldeTitel(nachricht: string): void {
    const titel = this.titelOffen ? simulierterTitel(nachricht) : "";
    if (!titel) return;
    this.titelOffen = false;
    this.empfaenger({ art: "titel", titel });
  }

  /** Spielt das Drehbuch zu einem Text ab. Gibt zurück, wie viele Zeichen der Agent geschrieben hat. */
  private async spiele(text: string): Promise<number> {
    let geschrieben = 0;
    for (const schritt of findeSchritte(text)) {
      if (this.abgebrochen) return geschrieben;

      if ("warten" in schritt) {
        await this.warte(schritt.warten);
      } else if ("denken" in schritt) {
        await this.denke(schritt.denken);
      } else if ("datei" in schritt) {
        await this.schreibeDatei(schritt.datei, schritt.inhalt);
      } else if ("tool" in schritt) {
        const aufrufId = randomUUID();
        this.empfaenger({ art: "tool_start", aufrufId, toolName: schritt.tool, argumente: schritt.argumente });
        await pause(300);
        const { erfolgreich, ergebnis } = await this.fuehreAus(schritt, aufrufId);
        this.empfaenger({ art: "tool_ende", aufrufId, erfolgreich, ergebnis });
        // Wie ein echtes Modell auf einen Änderungswunsch reagieren: mit dem Drehbuch dafür
        if (!erfolgreich && ergebnis.includes("wünscht Änderungen")) return geschrieben + (await this.spiele(ergebnis));
        // Abgelehnt (E-158): wie ein echtes Modell ohne den Schritt zu Ende kommen und sagen, was fehlt
        if (!erfolgreich && ergebnis.includes("abgelehnt")) {
          const ende = `*(Simulation)* \`${schritt.tool}\` wurde abgelehnt und nicht ausgeführt. Den Rest habe ich ohne diesen Schritt erledigt; was davon abhing, bleibt offen.`;
          await this.schreibe(ende);
          return geschrieben + ende.length;
        }
      } else {
        const { agentName, auftrag, abgeschalteteSkills } = this.einstellungen;
        const ausgabe = schritt.text
          .replace("{eingabe}", text)
          .replace("{modell}", this.modellText())
          .replace("{agent}", agentName)
          .replace("{auftrag}", auftrag.trim() || "(leer)")
          .replace("{abgeschaltet}", abgeschalteteSkills.join(", ") || "keine");
        await this.schreibe(ausgabe);
        geschrieben += ausgabe.length;
      }
    }
    return geschrieben;
  }

  /** Zeigt in der Simulation, welche Dateien beim Agenten ankommen und was er davon bekommt. */
  private async bestaetigeDateien(anhang: string, bilder: string[]): Promise<number> {
    const dateien = anhang.split("\n").filter((z) => z.startsWith("- ")).map((z) => z.slice(2));
    const mitText = (anhang.match(/<datei name=/g) ?? []).length;
    const antwort =
      `(Simulation) Angekommen: ${dateien.length} ${dateien.length === 1 ? "Datei" : "Dateien"}` +
      `${mitText > 0 ? `, ${mitText} davon mit Text in der Nachricht` : ""}${bilder.length > 0 ? `, ${bilder.length} als Bild angehängt` : ""}:\n` +
      dateien.map((d) => `- ${d}`).join("\n") +
      "\n\n";
    await this.schreibe(antwort);
    return antwort.length;
  }

  /**
   * Voice Agent: kein Drehbuch, sondern eine kurze gesprochene Antwort. Im Chat (mit seinen Werkzeugen)
   * spielt die Simulation die Rolle nach: Meldungen der App ansagen, „Stand“ abfragen, „ja, freigeben“
   * umsetzen, Grüße selbst beantworten, „beauftrage …“ bzw. einen Agenten aus „Darf beauftragen“ beim
   * Namen genannt mit agent_beauftragen (E-118) – alles andere als Auftrag an den Agenten des Chats geben.
   */
  private async antworteImGespraech(text: string): Promise<number> {
    await this.warte(300);
    const nutzer = (text.split("[Der Nutzer sagt]\n")[1] ?? text).trim();
    const werkzeug = (name: string) => this.einstellungen.plattformTools.find((t) => t.name === name);
    let antwort: string;
    if (!werkzeug("an_agent_geben")) {
      antwort = `Simulation. Ich habe verstanden: ${nutzer.replace(/[.!?]+$/, "")}. Ich bin kein echtes Sprachmodell, aber Erkennung und Stimme laufen wirklich auf diesem Rechner.`;
    } else if (text.startsWith("[Meldung der App]") && /Auftrag #\d+ an .+ ist zu Ende/.test(text)) {
      const [, nr, name] = text.match(/Auftrag #(\d+) an (.+?) ist zu Ende/)!;
      antwort = `Auftrag ${nr} an ${name} ist fertig. Das Ergebnis steht im Chat.`;
    } else if (text.startsWith("[Meldung der App]")) {
      const meldung = text.split("\n").slice(1).join(" ").replace(/\s+/g, " ");
      antwort = /wartet auf eine Entscheidung/.test(meldung)
        ? `Der Agent braucht dich: ${meldung.split(":").slice(1).join(":").split("Sag kurz")[0].trim()} Soll ich freigeben?`
        : `${meldung.split(".")[0]}. Die Antwort steht im Chat.`;
    } else if (/^(hallo|hi|hey|guten|wer bist du|danke)/i.test(nutzer)) {
      antwort = "Hallo! Ich bin die Stimme dieses Chats. Sag mir, was der Agent tun soll – ich gebe es weiter.";
    } else if (/stand|was macht|fertig\?/i.test(nutzer)) {
      const stand = String(await this.rufeWerkzeug("stand_abfragen", {}));
      antwort = `Kurz zum Stand: ${stand.split("\n")[0]}`;
    } else if (/freigeb|verwirf|verwerf/i.test(nutzer)) {
      const stand = String(await this.rufeWerkzeug("stand_abfragen", {}));
      const nr = Number(stand.match(/(?:Freigabe|Rückfrage) #(\d+)/)?.[1]);
      antwort = nr
        ? String(await this.rufeWerkzeug("entscheiden", { nr, entscheidung: /freigeb/i.test(nutzer) ? "freigeben" : "verwerfen" }))
        : "Gerade wartet nichts auf eine Entscheidung.";
    } else if (this.genannterAgent(nutzer)) {
      const agent = this.genannterAgent(nutzer)!;
      const ergebnis = String(await this.rufeWerkzeug("agent_beauftragen", { agent: agent.id, auftrag: nutzer }));
      antwort = ergebnis.startsWith("Auftrag") ? `Alles klar, ${agent.name} kümmert sich darum. Ich sag dir Bescheid, wenn das Ergebnis da ist.` : ergebnis;
    } else {
      const ergebnis = String(await this.rufeWerkzeug("an_agent_geben", { auftrag: nutzer }));
      antwort = ergebnis.startsWith("Übergeben") ? "Alles klar, ich gebe das an den Agenten weiter. Ich sag dir Bescheid, wenn er fertig ist." : ergebnis;
    }
    await this.schreibe(antwort);
    return antwort.length;
  }

  /**
   * Sprachassistent mit agent_beauftragen: der Agent aus seiner Liste, den der Nutzer beim Namen nennt –
   * oder der erste, wenn er nur „beauftrage …“ sagt. Null: an den Agenten des Chats weitergeben.
   */
  private genannterAgent(nutzer: string): { id: string; name: string } | null {
    const werkzeug = this.einstellungen.plattformTools.find((t) => t.name === "agent_beauftragen");
    if (!werkzeug) return null;
    const agenten = ((werkzeug.parameter as any)?.properties?.agent?.enum ?? []).map((id: string) => ({
      id,
      name: werkzeug.beschreibung.split("\n").find((z) => z.startsWith(`- ${id} – `))?.slice(id.length + 5).split(":")[0] ?? id,
    }));
    const klein = nutzer.toLowerCase();
    return agenten.find((a: { name: string }) => klein.includes(a.name.toLowerCase())) ?? (/beauftrag/i.test(nutzer) ? (agenten[0] ?? null) : null);
  }

  /** Ruft ein eigenes Werkzeug der Sitzung auf – sichtbar als Tool-Aufruf wie bei Copilot. */
  private async rufeWerkzeug(name: string, argumente: Record<string, unknown>): Promise<string> {
    const werkzeug = this.einstellungen.plattformTools.find((t) => t.name === name);
    if (!werkzeug) return `Kein Werkzeug ${name}.`;
    const aufrufId = randomUUID();
    this.empfaenger({ art: "tool_start", aufrufId, toolName: name, argumente });
    const ergebnis = await werkzeug.fuehreAus(argumente);
    this.empfaenger({ art: "tool_ende", aufrufId, erfolgreich: !ergebnis.startsWith("Fehler"), ergebnis });
    return ergebnis;
  }

  /** Damit man in der Simulation sieht, dass die Modellwahl des Chats ankommt. */
  private modellText(): string {
    const { modell, denkaufwand, kontext } = this.einstellungen;
    return [modell || "automatisch", denkaufwand && `Thinking Effort ${denkaufwand}`, kontext === "lang" && "langer Kontext"]
      .filter(Boolean)
      .join(", ");
  }

  /** Fragt das Gateway und ruft das Tool beim MCP-Server auf, wenn es erlaubt ist. */
  private async fuehreAus(schritt: ToolSchritt, aufrufId: string): Promise<{ erfolgreich: boolean; ergebnis: string }> {
    const { gateway, mcpServer, plattformTools } = this.einstellungen;

    const plattformTool = plattformTools.find((t) => t.name === schritt.tool);
    if (plattformTool) {
      if (schritt.tool === "ergebnis_melden") this.ergebnisGemeldet = true;
      if (schritt.tool === "agent_beauftragen") this.auftragErteilt = true;
      return { erfolgreich: true, ergebnis: await plattformTool.fuehreAus(schritt.argumente ?? {}) };
    }

    const adresse = gateway.zerlege(schritt.tool);

    // Kein MCP-Tool eines eingetragenen Servers: das Ergebnis steht im Drehbuch.
    if (!adresse) return { erfolgreich: !schritt.fehlgeschlagen, ergebnis: schritt.ergebnis ?? "" };

    const entscheidung = await gateway.vorAufruf(adresse, schritt.argumente, aufrufId);
    if (!entscheidung.ausfuehren) return { erfolgreich: false, ergebnis: entscheidung.grund };

    try {
      const server = mcpServer.find((s) => s.schluessel === adresse.server);
      if (!server) throw new Error(`Server ${adresse.server} war beim Start der Sitzung nicht eingetragen.`);
      const antwort = await this.aufrufer.rufeAuf(server, adresse.tool, schritt.argumente, this.einstellungen.workspaceOrdner);
      if (!antwort.fehler) gateway.nachAufruf(adresse, schritt.argumente, antwort.text, aufrufId);
      return { erfolgreich: !antwort.fehler, ergebnis: antwort.text };
    } catch (fehler) {
      return { erfolgreich: false, ergebnis: (fehler as Error).message };
    }
  }

  /**
   * Orchestrator (im Workflow und im Chat): beauftragt jeden verfügbaren Agenten einmal, nacheinander,
   * und schreibt danach eine kurze Zusammenfassung (sie ist bei Text-Ergebnissen das Ergebnis). Nicht beim
   * Fortsetzen nach einer Unterbrechung – dann sind die Aufträge schon erteilt.
   */
  private async beauftrageAgenten(text: string): Promise<number> {
    const werkzeug = this.einstellungen.plattformTools.find((t) => t.name === "agent_beauftragen");
    // Der Sprachassistent beauftragt nur, wenn der Nutzer es sagt (antworteImGespraech)
    if (this.einstellungen.nurGespraech) return 0;
    if (!werkzeug || this.auftragErteilt || this.abgebrochen || text.startsWith("[Hinweis der App:")) return 0;
    const agenten: string[] = (werkzeug.parameter as any)?.properties?.agent?.enum ?? [];
    const ergebnisse: string[] = [];
    for (const agent of agenten) {
      if (this.abgebrochen) return 0;
      // Name aus der Liste in der Tool-Beschreibung ("- <kennung> – <Name>: …"), sonst die Kennung
      const name = werkzeug.beschreibung.split("\n").find((z) => z.startsWith(`- ${agent} – `))?.slice(agent.length + 5).split(":")[0] ?? agent;
      await this.schreibe(`Ich beauftrage ${name}, weil sein Beitrag für das Ziel gebraucht wird.`);
      const ziel = text.split("## Ziel\n")[1]?.split("\n")[0] ?? text.split("\n")[0];
      const argumente = { agent, auftrag: `(Simulation) Bitte erledige deinen Teil des Ziels und berichte. Ziel: ${ziel}` };
      const aufrufId = randomUUID();
      this.empfaenger({ art: "tool_start", aufrufId, toolName: werkzeug.name, argumente });
      const ergebnis = await werkzeug.fuehreAus(argumente);
      this.empfaenger({ art: "tool_ende", aufrufId, erfolgreich: !ergebnis.startsWith("Fehler"), ergebnis });
      ergebnisse.push(ergebnis.split("\n")[0]);
    }
    const zusammenfassung = `*(Simulation)* Zusammenfassung des Orchestrators: ${agenten.length} Agent(en) beauftragt.\n\n${ergebnisse.map((e) => `- ${e}`).join("\n")}`;
    await this.schreibe(zusammenfassung);
    return zusammenfassung.length;
  }

  /** Ruft ergebnis_melden mit Beispielwerten passend zum Schema auf, falls das Drehbuch es nicht getan hat. */
  private async meldeBeispielergebnis(text: string): Promise<void> {
    const werkzeug = this.einstellungen.plattformTools.find((t) => t.name === "ergebnis_melden");
    if (!werkzeug || this.ergebnisGemeldet || this.abgebrochen) return;
    const argumente = beispielWert("ergebnis", werkzeug.parameter, saat(text));
    const aufrufId = randomUUID();
    this.empfaenger({ art: "tool_start", aufrufId, toolName: werkzeug.name, argumente });
    await pause(200);
    this.empfaenger({ art: "tool_ende", aufrufId, erfolgreich: true, ergebnis: await werkzeug.fuehreAus(argumente) });
  }

  /**
   * Wie das Datei-Werkzeug von Copilot: Datei im Workspace schreiben, als Tool-Aufruf „edit“ sichtbar.
   * Außerhalb des Workspace wird abgelehnt – wie bei Copilot durch die Berechtigungsprüfung.
   */
  private async schreibeDatei(datei: string, inhalt: string): Promise<void> {
    const aufrufId = randomUUID();
    this.empfaenger({ art: "tool_start", aufrufId, toolName: "edit", argumente: { path: datei } });
    await pause(300);
    const ziel = path.resolve(this.einstellungen.workspaceOrdner, datei);
    if (!liegtImOrdner(this.einstellungen.workspaceOrdner, ziel)) {
      this.empfaenger({ art: "tool_ende", aufrufId, erfolgreich: false, ergebnis: "Schreiben ist nur im Workspace-Ordner erlaubt." });
      return;
    }
    this.einstellungen.vorSchreiben?.(ziel);
    fs.mkdirSync(path.dirname(ziel), { recursive: true });
    fs.writeFileSync(ziel, inhalt, "utf8");
    this.empfaenger({ art: "tool_ende", aufrufId, erfolgreich: true, ergebnis: `${datei} geschrieben (${inhalt.split("\n").length} Zeilen).` });
  }

  /** Gibt den Text Wort für Wort aus, wie ein echtes Modell beim Streamen. */
  private async schreibe(text: string): Promise<void> {
    for (const wort of text.split(/(?<=\s)/)) {
      if (this.abgebrochen) return;
      this.empfaenger({ art: "agent_schreibt", textTeil: wort });
      await pause(25);
    }
    this.empfaenger({ art: "agent_nachricht", text });
  }

  /** Denkt „laut“: Stück für Stück wie ein echtes Modell, danach der ganze Gedankengang. */
  private async denke(text: string): Promise<void> {
    for (const wort of text.split(/(?<=\s)/)) {
      if (this.abgebrochen) return;
      this.empfaenger({ art: "agent_denkt", textTeil: wort });
      await pause(30);
    }
    this.empfaenger({ art: "gedanke", text });
  }

  /** Wartet, lässt sich aber durch Abbrechen unterbrechen. */
  private async warte(ms: number): Promise<void> {
    const ende = Date.now() + ms;
    while (Date.now() < ende && !this.abgebrochen) await pause(100);
  }

  async abbrechen(): Promise<void> {
    this.abgebrochen = true;
  }

  async trennen(): Promise<void> {}
}

/** Zahl aus dem Text – damit verschiedene Nachrichten (z. B. je Ticket) verschiedene, aber wiederholbare Werte bekommen. */
function saat(text: string): number {
  let wert = 0;
  for (const zeichen of text) wert = (wert * 31 + zeichen.charCodeAt(0)) >>> 0;
  return wert;
}

/**
 * Beispielwert passend zum JSON Schema von ergebnis_melden: Auswahl je nach Nachricht, ja/nein immer ja,
 * Zahlen 1, Texte mit Hinweis auf die Simulation, Objekte und Listen mit ihren Feldern.
 */
function beispielWert(name: string, schema: any, zahl: number): unknown {
  if (Array.isArray(schema?.enum) && schema.enum.length > 0) return schema.enum[zahl % schema.enum.length];
  switch (schema?.type) {
    case "boolean":
      return true;
    case "number":
    case "integer":
      return 1;
    case "array":
      return schema.items?.type === "object" || schema.items?.enum
        ? [beispielWert(name, schema.items, zahl)]
        : ["(Simulation) Eintrag 1", "(Simulation) Eintrag 2"];
    case "object":
      return Object.fromEntries(
        Object.entries((schema.properties ?? {}) as Record<string, unknown>).map(([feld, teil], i) => [feld, beispielWert(feld, teil, zahl + i)]),
      );
    default:
      return `(Simulation) ${schema?.description || name}`;
  }
}

/** Füllwörter, die in einem Titel nichts verloren haben */
const fuellwoerter = new Set("der die das den dem des ein eine einen einem einer und oder bitte mal kannst du mir mich ich wir uns zu im in am an auf für mit von ist sind es".split(" "));

/**
 * Titel wie ihn Copilot vergeben würde – hier nur grob: die ersten vier tragenden Wörter, groß geschrieben.
 * Die Kopfzeile eines Auftrags („Auftrag #1 von …:“), Hinweise und Meldungen der App zählen nicht; beim
 * Sprachassistenten zählt nur, was der Nutzer sagt (nicht der mitgeschickte Stand des Chats).
 */
export function simulierterTitel(nachricht: string): string {
  if (nachricht.startsWith("[Meldung der App]")) return "";
  const gesagt = nachricht.includes("[Der Nutzer sagt]\n") ? nachricht.split("[Der Nutzer sagt]\n").pop()! : nachricht;
  const zeilen = gesagt.split("\n").filter((z) => z.trim() && !/^Auftrag #\d+ von /.test(z) && !z.startsWith("["));
  const woerter = (zeilen[0] ?? "").replace(/[^\p{L}\p{N}_/\s-]/gu, " ").split(/\s+/).filter((w) => w && !fuellwoerter.has(w.toLowerCase()));
  return woerter
    .slice(0, 4)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

export class SimulationsLaufzeit implements AgentenLaufzeit {
  readonly name = "simulation";
  private aufrufer: McpAufrufer;

  constructor(aufrufer: McpAufrufer) {
    this.aufrufer = aufrufer;
  }

  async starte(einstellungen: SitzungsEinstellungen, empfaenger: EreignisEmpfaenger): Promise<AgentenSitzung> {
    return new SimulationsSitzung(randomUUID(), einstellungen, empfaenger, this.aufrufer, true);
  }

  async setzeFort(sitzungId: string, einstellungen: SitzungsEinstellungen, empfaenger: EreignisEmpfaenger): Promise<AgentenSitzung> {
    return new SimulationsSitzung(sitzungId, einstellungen, empfaenger, this.aufrufer, false);
  }

  async loescheSitzung(): Promise<void> {}

  async modelle(): Promise<ModellInfo[]> {
    return simulierteModelle;
  }

  async anmeldung(): Promise<{ angemeldet: boolean | null; text: string }> {
    return { angemeldet: null, text: "Nicht nötig – die Simulation spricht nicht mit Copilot." };
  }

  // Die MCP-Verbindungen gehören dem Aufrufer und werden beim Herunterfahren dort geschlossen.
  async beenden(): Promise<void> {}
}
