// Das Tool-Gateway entscheidet bei jedem Aufruf eines MCP-Tools nach der Regel, die David
// eingestellt hat: erlauben, melden, freigabe oder verbieten.
// Es weiß nichts von Copilot oder Simulation – beide Laufzeiten fragen es auf dieselbe Weise.
// Die Regeln werden bei jedem Aufruf neu gelesen, damit Änderungen in der App sofort wirken.
//
// Freigabe im Chat (E-54): Der Aufruf wartet, bis David entschieden hat. Gibt er frei, läuft das
// Tool ganz normal und der Agent bekommt das echte Ergebnis.
// In Workflows wartet der Aufruf ebenso (E-72). Lehnt David ab, erfährt der Agent es als Ergebnis des
// Aufrufs und macht ohne diesen Schritt weiter – im Chat wie im Workflow (E-158). Anhalten geht über „Stopp“.
// Je Tool gibt es zwei Regeln (E-168): im Chat und für geplante Aufgaben/Workflows („hintergrund“) – welche
// gilt, sagt `umgebung` im Kontext (aufgaben.ts, umgebungDer).
// Probelauf eines Workflows: Was sonst ohne Rückfrage liefe (erlauben, melden), braucht eine Freigabe –
// außer bei Tools, die laut Server nur lesen (MCP-Angabe readOnlyHint).
// Der frühere Weg ohne Warten (Vorschlag ablegen, weiterarbeiten, E-44/E-45) ist ausgebaut: Jeder
// Aufruf wartet, im Chat wie im Workflow.
import { eingebautServer, nurLesendeEingebaute } from "../../gemeinsam/eingebaut.ts";
import { einrichterId, einrichtungServer } from "../../gemeinsam/einrichter.ts";
import type { Ereignis, ToolRegel, Umgebung } from "../../gemeinsam/typen.ts";
import { hatServer } from "../agenten/agenten-ordner.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { skriptServer } from "../instructions/skript-werkzeug.ts";
import { holeServer } from "../mcp/server-liste.ts";
import { legeAb, schliesseAb } from "../datenbank/postfach.ts";
import { regelFuer as regelVon } from "../agenten/tool-regeln.ts";
import type { NutzerEntscheidung } from "../postfach/entscheidungen.ts";

/** Welches Tool auf welchem Server gemeint ist. */
export interface ToolAdresse {
  server: string;
  tool: string;
}

export type Entscheidung = { ausfuehren: true } | { ausfuehren: false; grund: string };

/** So heißt ein MCP-Tool zur Laufzeit: "<server>-<tool>", z. B. "jira-ticket_lesen" (Phase 0, C4). */
export function laufzeitName(adresse: ToolAdresse): string {
  return `${adresse.server}-${adresse.tool}`;
}

export interface GatewayKontext {
  db: Datenbank;
  agentId: string;
  aufgabeId: string;
  /** Für die Anzeige im Chat, wenn ein Vorschlag oder eine Meldung entsteht. */
  melde: (ereignis: Ereignis) => void;
  /**
   * Wartet, bis David über den Vorschlag entschieden hat (im Chat oder im Postfach). Fehlt nur, wo das
   * Gateway bloß Regeln nachschlägt (Postfach-Dienst, Sprechen) – ein Aufruf mit Freigabe wird dort abgelehnt.
   */
  warteAufNutzer?: (nr: number) => Promise<NutzerEntscheidung>;
  /** Probelauf eines Workflows: jedes verändernde Tool nur mit Freigabe */
  probelauf?: boolean;
  /** Welche der beiden Regeln gilt; fehlt = Chat */
  umgebung?: Umgebung;
  /**
   * Tools, die dieser Aufgabe weggenommen sind (Lauf einer geplanten Aufgabe): Sie gelten wie „verbieten“,
   * gleich welche Regel der Agent hat. Wird bei jedem Aufruf neu gefragt, Änderungen wirken also sofort.
   */
  gesperrt?: (adresse: ToolAdresse) => boolean;
}

export class ToolGateway {
  private kontext: GatewayKontext;
  /** Freigegebene Aufrufe, die noch laufen: Aufruf-Id (oder Tool-Name) → Nummer des Vorschlags. */
  private freigegeben = new Map<string, number>();
  /** Je Tool: wie viele freigegebene Aufrufe die Berechtigungsprüfung noch durchlassen darf. */
  private durchlassen = new Map<string, number>();

  constructor(kontext: GatewayKontext) {
    this.kontext = kontext;
  }

  /**
   * Macht aus dem Laufzeit-Namen Server und Tool. Server-Schlüssel enthalten keinen Bindestrich,
   * deshalb trennt der erste Bindestrich eindeutig. Null, wenn kein eingetragener Server passt –
   * dann ist es ein eingebautes Werkzeug von Copilot (Dateien lesen usw.).
   */
  zerlege(toolName: string): ToolAdresse | null {
    const trenner = toolName.indexOf("-");
    if (trenner <= 0) return null;
    const server = toolName.slice(0, trenner);
    if (!holeServer(server)) return null;
    return { server, tool: toolName.slice(trenner + 1) };
  }

  regel(adresse: ToolAdresse): ToolRegel {
    if (this.kontext.gesperrt?.(adresse)) return "verbieten";
    const regelFuer = (server: string) => regelVon(this.kontext.agentId, server, adresse.tool, this.kontext.umgebung ?? "chat");
    // skript_ausfuehren ist ein Werkzeug der App, kein MCP-Server – Regel wie bei Tools, voreingestellt Freigabe.
    // Ein Skript kann alles ändern, deshalb im Probelauf immer mit Freigabe.
    if (adresse.server === skriptServer) {
      const regel = regelFuer(skriptServer);
      return this.kontext.probelauf && regel !== "verbieten" ? "freigabe" : regel;
    }
    // Eingebaute Werkzeuge (E-162): Regel wie bei Tools, voreingestellt Erlauben. Im Probelauf braucht,
    // was etwas ändert (Projektgedächtnis, Word/Excel/PowerPoint), eine Freigabe.
    if (adresse.server === eingebautServer) {
      const regel = regelFuer(eingebautServer);
      const aendert = !nurLesendeEingebaute.includes(adresse.tool);
      return this.kontext.probelauf && aendert && (regel === "erlauben" || regel === "melden") ? "freigabe" : regel;
    }
    // Werkzeuge des Einrichters (E-174): Regel wie bei Tools, voreingestellt Freigabe. Sie gibt es nur in Davids
    // eigenem Chat, nie im Probelauf – dort wären sie ohnehin gesperrt.
    if (adresse.server === einrichtungServer) {
      if (this.kontext.probelauf || this.kontext.agentId !== einrichterId) return "verbieten";
      return regelFuer(einrichtungServer);
    }
    // Ein Server, der nicht (mehr) eingetragen ist, hat keine Regeln – also gesperrt.
    const server = holeServer(adresse.server);
    if (!server) return "verbieten";
    // Ebenso ein Server, den der Agent nicht benutzen darf (Agenten-Seite).
    if (!hatServer(this.kontext.agentId, adresse.server)) return "verbieten";
    const regel = regelFuer(adresse.server);
    if (this.kontext.probelauf && (regel === "erlauben" || regel === "melden")) {
      // Unbekannte Tools (nie ausgelesen) gelten als verändernd – im Zweifel lieber fragen.
      const nurLesend = server.tools.find((t) => t.name === adresse.tool)?.nurLesend === true;
      if (!nurLesend) return "freigabe";
    }
    return regel;
  }

  /**
   * Läuft vor dem Aufruf. Bei "freigabe" entsteht hier der Vorschlag; im Chat wartet der Aufruf
   * dann auf Davids Entscheidung. `aufrufId` verbindet Vorschlag und Tool-Aufruf in der Anzeige.
   */
  async vorAufruf(adresse: ToolAdresse, argumente: unknown, aufrufId?: string): Promise<Entscheidung> {
    const name = laufzeitName(adresse);
    switch (this.regel(adresse)) {
      case "erlauben":
      case "melden":
        return { ausfuehren: true };

      case "freigabe": {
        if (!this.kontext.warteAufNutzer) return { ausfuehren: false, grund: `Nicht ausgeführt: ${name} braucht eine Freigabe, und hier kann niemand freigeben.` };
        const nr = this.legeAb("freigabe", adresse, argumente, undefined, aufrufId);
        const entscheidung = await this.kontext.warteAufNutzer(nr);
        if (entscheidung.art === "freigegeben") {
          this.freigegeben.set(aufrufId ?? name, nr);
          this.durchlassen.set(name, (this.durchlassen.get(name) ?? 0) + 1);
          return { ausfuehren: true };
        }
        if (entscheidung.art === "verworfen") {
          return {
            ausfuehren: false,
            grund:
              `Nicht ausgeführt: Der Nutzer hat Vorschlag #${nr} abgelehnt. Wiederhole den Aufruf nicht und suche keinen anderen Weg dafür. ` +
              `Mach ohne diesen Schritt weiter, soweit das sinnvoll ist, und sage in deinem Ergebnis deutlich, dass er abgelehnt wurde.`,
          };
        }
        return {
          ausfuehren: false,
          grund:
            `Nicht ausgeführt: Der Nutzer hat Vorschlag #${nr} nicht freigegeben und wünscht Änderungen:\n${entscheidung.text}\n\n` +
            `Rufe das Tool mit entsprechend geänderten Argumenten erneut auf.`,
        };
      }

      case "verbieten":
        return {
          ausfuehren: false,
          grund: this.kontext.gesperrt?.(adresse)
            ? `Nicht ausgeführt: Das Tool ${name} ist in dieser Aufgabe gesperrt. Suche keinen anderen Weg dafür.`
            : `Nicht ausgeführt: Das Tool ${name} ist für diesen Agenten gesperrt. Suche keinen anderen Weg dafür.`,
        };
    }
  }

  /**
   * Läuft nach einem erfolgreichen Aufruf. Bei "melden" entsteht ein Postfach-Eintrag mit dem
   * Ergebnis; bei einem freigegebenen Vorschlag kommt das Ergebnis an den Vorschlag.
   */
  nachAufruf(adresse: ToolAdresse, argumente: unknown, ergebnis: string, aufrufId?: string): void {
    const schluessel = aufrufId ?? laufzeitName(adresse);
    const nr = this.freigegeben.get(schluessel);
    if (nr !== undefined) {
      this.freigegeben.delete(schluessel);
      schliesseAb(this.kontext.db, nr, { status: "freigegeben", ergebnis });
    }
    if (this.regel(adresse) === "melden") this.legeAb("meldung", adresse, argumente, ergebnis);
  }

  /**
   * Für die zweite, unabhängige Sperre (Berechtigungsprüfung): Darf der Aufruf ausgeführt werden?
   * Bei "freigabe" nur, wenn David ihn gerade freigegeben hat – je Freigabe genau einmal.
   */
  darfAusfuehren(adresse: ToolAdresse): boolean {
    const regel = this.regel(adresse);
    if (regel === "erlauben" || regel === "melden") return true;
    if (regel !== "freigabe") return false;
    const name = laufzeitName(adresse);
    const anzahl = this.durchlassen.get(name) ?? 0;
    if (anzahl === 0) return false;
    this.durchlassen.set(name, anzahl - 1);
    return true;
  }

  /**
   * Alle bekannten Tools mit der Regel "verbieten". Sie werden dem Agenten gar nicht erst
   * angeboten – das spart Credits, weil er sie dann nicht ausprobiert.
   */
  verboteneTools(server: { schluessel: string; tools: { name: string }[] }[]): ToolAdresse[] {
    return server.flatMap((s) =>
      s.tools.map((t) => ({ server: s.schluessel, tool: t.name })).filter((adresse) => this.regel(adresse) === "verbieten"),
    );
  }

  private legeAb(art: "freigabe" | "meldung", adresse: ToolAdresse, argumente: unknown, ergebnis?: string, aufrufId?: string): number {
    const nr = legeAb(this.kontext.db, { aufgabeId: this.kontext.aufgabeId, art, ...adresse, argumente, ergebnis });
    this.kontext.melde({
      art: "postfach",
      postfachNr: nr,
      eintragsArt: art,
      toolName: laufzeitName(adresse),
      ...(aufrufId ? { aufrufId } : {}),
    });
    return nr;
  }
}
