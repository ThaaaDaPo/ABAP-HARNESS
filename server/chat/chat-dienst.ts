// Verbindet Aufgaben, Agenten, Laufzeit, Datenbank und Live-Anzeige.
// Hier steht der Ablauf "Nachricht einreihen → Agent arbeitet → Ereignisse speichern und anzeigen".
//
// Jeder Chat läuft für sich (E-57): Chats arbeiten gleichzeitig, auch zwei Chats desselben Agenten.
// Jeder Chat hat seine eigene Sitzung. Innerhalb eines Chats geht es der Reihe nach – kommt während
// eines Laufs etwas dazu (Fortsetzung aus dem Postfach), wartet es in der Warteschlange.
//
// Freigaben und Rückfragen im Chat (E-54): Der Agent wartet mitten im Tool-Aufruf auf David. Hat
// David entschieden, geht der Aufruf an genau der Stelle weiter. Lehnt er ab, endet die Aufgabe nicht:
// Der Agent erfährt es und macht ohne den Schritt weiter (E-158).
//
// Workflows: Agenten und Orchestratoren eines Laufs sind ebenfalls Aufgaben und laufen hier (arbeiteAn).
// Ihre Freigaben warten genauso im Aufruf – entschieden wird im Postfach oder, wenn ein Agent den
// Workflow im Chat gestartet hat, in diesem Chat (E-68).
//
// Aufträge im Chat: Ein Orchestrator (Agent, der andere beauftragen darf) gibt Agenten Aufträge. Jeder
// beauftragte Agent arbeitet als eigene Aufgabe mit Herkunft "auftrag"; seine Freigaben erscheinen im
// Chat des Orchestrators. Bricht
// David den Chat ab oder löscht ihn, gilt das auch für die beauftragten Agenten – verschachtelt bis unten.
import { randomUUID } from "node:crypto";
import type { AufgabenStatus, Ereignis, KontextStand, LiveStand, ModellInfo, ModellWahl } from "../../gemeinsam/typen.ts";
import { nurDirekt } from "../../gemeinsam/einrichter.ts";
import { holeAgent, standardAgentId } from "../agenten/agenten-ordner.ts";
import { chatDesLaufs, istProbelauf } from "../datenbank/workflow-laeufe.ts";
import * as aufgaben from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeEreignisse, sollGespeichertWerden, speichereEreignis } from "../datenbank/ereignisse.ts";
import { holeAlleServer } from "../mcp/server-liste.ts";
import { holeProjekt } from "../datenbank/projekte.ts";
import { hatOffeneFreigabeOderRueckfrage, holeEintrag, offeneRueckfragen, schliesseAb } from "../datenbank/postfach.ts";
import { speichereVerbrauch, summeDesLaufs } from "../datenbank/verbrauch.ts";
import * as warteschlange from "../datenbank/warteschlange.ts";
import { ToolGateway, type ToolAdresse } from "../gateway/gateway.ts";
import type { Einstellungen } from "../einstellungen.ts";
import { instructionsText, skillsFuerSitzung, type ZugeordneterSkill } from "../instructions/instructions-ordner.ts";
import { erstelleSkriptWerkzeug } from "../instructions/skript-werkzeug.ts";
import { arbeitsordnerDer, loescheArbeitsordner } from "../arbeitsordner/arbeitsordner.ts";
import { legeDateiAb, type Abgelegt } from "../dateien/ablage.ts";
import { anhangsText } from "../dateien/anhang-text.ts";
import { merkeVorher } from "../dateien/datei-staende.ts";
import type { AgentenLaufzeit, AgentenSitzung, SitzungsEinstellungen } from "../laufzeit/laufzeit.ts";
import { WartendeEntscheidungen, type NutzerEntscheidung } from "../postfach/entscheidungen.ts";
import { erstellePlattformTools, type PlattformTool } from "../postfach/plattform-tools.ts";
import { mitRegeln } from "../gateway/eingebaute-werkzeuge.ts";
import { Fehler } from "../fehler.ts";
import { LiveStaende } from "./live-stand.ts";
import { meldeUebersicht, verteile } from "./live-verteiler.ts";
import { letzteChatWahl, merkeChatWahl, wahlFuerLauf, type LaufQuelle } from "./modell-regel.ts";
import { uebergabenotiz } from "./uebergabenotiz.ts";

const neuerTitel = "Neuer Chat";

/** Ereignisse, die im Ablauf-Baum etwas ändern (nicht: Text-Stücke beim Schreiben, Modell, Verbrauch) */
const ablaufRelevant = new Set<Ereignis["art"]>(["tool_start", "tool_ende", "agent_nachricht", "postfach", "postfach_aktion", "abbruch", "fehler", "status"]);

/**
 * Was Workflows und Aufträge dem Chat-Dienst hinzufügen. Steht als Schnittstelle hier, damit es keinen
 * Kreis gibt. Es kann mehrere geben (Workflows, Aufträge im Chat).
 */
export interface ChatErgaenzung {
  /** Zusätzliche Tools der Sitzung (workflow_starten, ergebnis_melden, agent_beauftragen …). `gateway`: für eigene Regeln (Einrichter) */
  zusatzWerkzeuge(aufgabe: aufgaben.AufgabeIntern, gateway?: ToolGateway): PlattformTool[];
  /** Tools, die der Aufgabe weggenommen sind ("server/tool"), z. B. im Lauf einer geplanten Aufgabe. Bei jedem Aufruf neu gefragt. */
  gesperrteTools?(aufgabeId: string): string[];
  /** Nach jedem gemeldeten Modellaufruf, z. B. für das Credit-Limit eines Laufs */
  verbrauchGemeldet?(aufgabeId: string): void;
  /** Vorgaben für die Sitzung (zusätzlicher Text). Es gilt die erste Ergänzung, die welche liefert. */
  sitzungsVorgaben?(aufgabe: aufgaben.AufgabeIntern): SitzungsVorgaben | null;
  /** Der Status einer Aufgabe hat sich geändert (z. B. wartet auf David) */
  statusGeaendert?(aufgabeId: string, status: AufgabenStatus): void;
  /** Aufgaben, die diese beauftragt hat (verschachtelte Aufträge) – beim Abbrechen halten sie mit an */
  beauftragteVon?(aufgabeId: string): string[];
  /** Text hinter dem Auftrag, zusätzlich zu den Vorgaben – alle Ergänzungen, die welchen liefern (Projektkontext) */
  systemZusatz?(aufgabe: aufgaben.AufgabeIntern): string | null;
  /** Vor jeder Nachricht an den Agenten: was mitgeht bzw. im Chat angezeigt wird. `neueSitzung`: gerade aufgebaut */
  vorNachricht?(aufgabe: aufgaben.AufgabeIntern, neueSitzung: boolean): VorNachricht | null;
}

/** Was eine Ergänzung vor der Nachricht beiträgt – beides steht im Chat unter Davids Nachricht (E-114) */
export interface VorNachricht {
  /** Geht als Hinweis der App mit der Nachricht an den Agenten */
  hinweis?: string;
  /** Steht schon im Systemprompt der neuen Sitzung – nur zum Anzeigen */
  projekt?: string;
}

export interface SitzungsVorgaben {
  /** Ersetzt den Auftrag des Agenten (ersetzeAuftrag) oder wird angehängt */
  systemText: string;
  ersetzeAuftrag: boolean;
}

/** Ergebnis eines Laufs für einen Workflow-Schritt */
export interface SchrittAntwort {
  /** Letzte Antwort des Agenten */
  text: string;
  /** Gesetzt, wenn der Lauf mit einem Fehler endete */
  fehler: string | null;
  /** Abgebrochen oder verworfen */
  abgebrochen: boolean;
}

export class ChatDienst {
  private db: Datenbank;
  private laufzeit: AgentenLaufzeit;
  private einstellungen: Einstellungen;
  /** Offene Sitzungen im Speicher, je Aufgabe. */
  private sitzungen = new Map<string, AgentenSitzung>();
  /** Chats, in denen gerade ein Lauf steckt – auch wenn er gerade auf David wartet. */
  private laufend = new Set<string>();
  /** Aufgaben, deren Agent oder Konfiguration sich geändert hat: Die Sitzung wird vor dem nächsten Lauf neu aufgebaut. */
  private veraltet = new Set<string>();
  /** Mit welcher Modellwahl die offene Sitzung gebaut ist (JSON). Braucht ein Lauf eine andere, wird sie neu aufgebaut. */
  private sitzungsWahl = new Map<string, string>();
  /** Tool-Aufrufe im Chat, die auf Davids Entscheidung warten */
  private entscheidungen = new WartendeEntscheidungen();
  /** Füllstand des Context Windows je Chat, wie Copilot ihn zuletzt gemeldet hat (nur im Speicher) */
  private kontextStaende = new Map<string, KontextStand>();
  /** Je laufendem Chat: Kennung des Laufs und Agent – damit der Verbrauch einer Nachricht zusammenbleibt */
  private laeufe = new Map<string, { lauf: string; agentId: string }>();
  private ergaenzungen: ChatErgaenzung[] = [];
  /** Übergabenotiz für die nächste Nachricht, wenn die gespeicherte Sitzung nicht fortzusetzen war (V-10) */
  private uebergaben = new Map<string, string>();
  /** Was in laufenden Chats gerade nur live mitläuft – für den Wechsel zurück in den Chat */
  private live = new LiveStaende();
  /** Aufgaben, deren Sitzung gerade neu aufgebaut wurde und noch keine Nachricht hatte */
  private neuAufgebaut = new Set<string>();

  constructor(db: Datenbank, laufzeit: AgentenLaufzeit, einstellungen: Einstellungen) {
    this.db = db;
    this.laufzeit = laufzeit;
    this.einstellungen = einstellungen;
  }

  ergaenze(ergaenzung: ChatErgaenzung): void {
    this.ergaenzungen.push(ergaenzung);
  }

  /** Nach dem Start: Was beim Beenden lief, bekommt einen Hinweis und seinen Status neu; was eingereiht war, kommt dran. */
  starte(): void {
    for (const aufgabe of aufgaben.holeAlleAufgaben(this.db)) {
      if (aufgabe.status !== "arbeitet") continue;
      this.melde(aufgabe.id, { art: "abbruch", text: "Unterbrochen: Die App wurde beendet, während der Agent arbeitete." });
      this.aktualisiereStatus(aufgabe.id);
    }
    this.arbeiteWeiter();
  }

  /**
   * Legt einen Chat an. Chats ohne Inhalt werden dabei weggeräumt, damit sich keine leeren sammeln.
   * Der neue Chat übernimmt die zuletzt im Chat gewählte Modellwahl (E-115).
   */
  async neueAufgabe(agentId: string = standardAgentId, projektId: string | null = null): Promise<aufgaben.AufgabeIntern> {
    if (!holeAgent(agentId)) throw new Fehler(400, `Den Agenten ${agentId} gibt es nicht.`);
    if (projektId && !holeProjekt(this.db, projektId)) throw new Fehler(400, "Das Projekt gibt es nicht.");
    for (const id of aufgaben.holeLeereAufgaben(this.db)) await this.loescheAufgabe(id);
    const aufgabe = aufgaben.legeAufgabeAn(this.db, neuerTitel, agentId);
    if (projektId) aufgaben.setzeProjekt(this.db, aufgabe.id, projektId);
    const vorgabe = await this.vorgabeFuerNeuenChat();
    if (vorgabe) aufgaben.setzeModellWahl(this.db, aufgabe.id, vorgabe);
    meldeUebersicht({ bereich: "aufgaben" });
    return aufgaben.holeAufgabe(this.db, aufgabe.id)!;
  }

  /**
   * Die zuletzt im Chat gewählte Modellwahl. Hat David noch nie gewählt, die des Standard-Agenten – so
   * bleibt es nach dem Umstieg beim bisherigen Modell. Steht das Modell nicht mehr zur Wahl: automatisch.
   */
  private async vorgabeFuerNeuenChat(): Promise<ModellWahl | null> {
    const wahl = letzteChatWahl(this.db) ?? holeAgent(standardAgentId)?.modellWahl ?? null;
    if (!wahl?.modell) return null;
    try {
      await this.pruefeModellWahl(wahl);
    } catch (fehler) {
      // Nur wenn die Laufzeit das Modell nicht (mehr) kennt; ist sie gerade nicht erreichbar, bleibt die Wahl.
      if (fehler instanceof Fehler) return null;
    }
    return wahl;
  }

  /** Löscht den Chat mit Verlauf, Postfach-Einträgen, Warteschlange, gespeicherter Sitzung und Arbeitsordner. */
  async loescheAufgabe(aufgabeId: string): Promise<void> {
    const aufgabe = aufgaben.holeAufgabe(this.db, aufgabeId);
    if (!aufgabe) throw new Fehler(404, "Aufgabe nicht gefunden");
    // Die Agenten, die der Orchestrator dieses Chats beauftragt hat, gehören zum Chat
    for (const auftrag of aufgaben.holeAuftraegeDesChats(this.db, aufgabeId)) {
      if (this.laufend.has(auftrag.id)) await this.brecheAb(auftrag.id);
    }
    // Wartet der Agent hier auf David, gilt der Vorschlag als verworfen und der Lauf endet.
    const wartetHier = this.wartetAufDavid(aufgabeId);
    if (this.laufend.has(aufgabeId) && !wartetHier) throw new Fehler(409, "Der Agent arbeitet gerade an diesem Chat. Bitte erst abbrechen.");
    for (const nr of this.entscheidungen.vonAufgabe(aufgabeId)) this.entscheide(nr, { art: "verworfen" });

    const sitzung = this.sitzungen.get(aufgabeId);
    this.sitzungen.delete(aufgabeId);
    this.veraltet.delete(aufgabeId);
    if (wartetHier) await sitzung?.abbrechen().catch(() => {});
    await sitzung?.trennen().catch(() => {});
    if (aufgabe.sitzungId) await this.laufzeit.loescheSitzung(aufgabe.sitzungId).catch(() => {});

    aufgaben.loescheAufgabe(this.db, aufgabeId);
    this.live.vergiss(aufgabeId);
    this.kontextStaende.delete(aufgabeId);
    loescheArbeitsordner(this.einstellungen.workspaceOrdner, aufgabeId);
    for (const auftrag of aufgaben.holeAuftraegeDesChats(this.db, aufgabeId)) await this.loescheAufgabe(auftrag.id);
    meldeUebersicht({ bereich: "aufgaben" });
    meldeUebersicht({ bereich: "postfach" });
  }

  modelle(): Promise<ModellInfo[]> {
    return this.laufzeit.modelle();
  }

  /**
   * Neue Modellwahl für den Chat. Gilt ab der nächsten Nachricht, auch wenn der Agent gerade arbeitet,
   * und wird zur Vorgabe für neue Chats (E-115). Die Sitzung baut holeSitzung bei Bedarf neu auf.
   */
  async setzeModellWahl(aufgabeId: string, wahl: ModellWahl): Promise<aufgaben.AufgabeIntern> {
    const aufgabe = aufgaben.holeAufgabe(this.db, aufgabeId);
    if (!aufgabe) throw new Fehler(404, "Aufgabe nicht gefunden");
    await this.pruefeModellWahl(wahl);
    aufgaben.setzeModellWahl(this.db, aufgabeId, wahl);
    if (aufgabe.herkunft === "chat") merkeChatWahl(this.db, wahl);
    meldeUebersicht({ bereich: "aufgaben" });
    return aufgaben.holeAufgabe(this.db, aufgabeId)!;
  }

  /**
   * Anderer Agent für den Chat (E-56). Gilt ab der nächsten Nachricht: Die Sitzung wird mit Auftrag,
   * Servern und Regeln des neuen Agenten fortgesetzt, der Verlauf bleibt.
   */
  setzeAgent(aufgabeId: string, agentId: string): aufgaben.AufgabeIntern {
    if (!aufgaben.holeAufgabe(this.db, aufgabeId)) throw new Fehler(404, "Aufgabe nicht gefunden");
    if (!holeAgent(agentId)) throw new Fehler(400, `Den Agenten ${agentId} gibt es nicht.`);
    const aufgabe = aufgaben.holeAufgabe(this.db, aufgabeId)!;
    if (nurDirekt(agentId) && (aufgabe.herkunft !== "chat" || aufgabe.workflowLauf !== null || aufgabe.elternAufgabe)) {
      throw new Fehler(403, "Den Einrichter gibt es nur in einem Chat, den du selbst führst.");
    }
    aufgaben.setzeAgent(this.db, aufgabeId, agentId);
    if (this.sitzungen.has(aufgabeId)) this.veraltet.add(aufgabeId);
    meldeUebersicht({ bereich: "aufgaben" });
    return aufgaben.holeAufgabe(this.db, aufgabeId)!;
  }

  /** Arbeitet der Agent in diesem Chat, wartet er auf David oder ist eine Nachricht eingereiht? */
  istBeschaeftigt(aufgabeId: string): boolean {
    return this.laufend.has(aufgabeId) || warteschlange.stehtAn(this.db, aufgabeId);
  }

  /** Arbeitet der Agent gerade in irgendeinem Chat? (Dann lässt er sich nicht löschen.) */
  agentArbeitet(agentId: string): boolean {
    return [...this.laufend].some((id) => aufgaben.holeAufgabe(this.db, id)?.agentId === agentId);
  }

  /** Prüft, ob die Laufzeit die Wahl kennt. Auch für das Standardmodell eines Agenten. */
  async pruefeModellWahl(wahl: ModellWahl): Promise<void> {
    if (wahl.kontext !== "standard" && wahl.kontext !== "lang") throw new Fehler(400, "Kontext muss standard oder lang sein.");
    if (!wahl.modell) {
      // Automatische Auswahl: Feineinstellungen hängen am Modell und gelten dann nicht.
      if (wahl.denkaufwand || wahl.kontext === "lang") throw new Fehler(400, "Thinking Effort und langer Kontext brauchen ein gewähltes Modell.");
      return;
    }
    const modell = (await this.laufzeit.modelle()).find((m) => m.id === wahl.modell);
    if (!modell) throw new Fehler(400, `Das Modell ${wahl.modell} steht nicht zur Wahl.`);
    if (wahl.denkaufwand && !modell.denkStufen.includes(wahl.denkaufwand)) {
      throw new Fehler(400, `${modell.name} kennt den Thinking Effort ${wahl.denkaufwand} nicht.`);
    }
    if (wahl.kontext === "lang" && !modell.langerKontext) throw new Fehler(400, `${modell.name} hat keinen langen Kontext.`);
  }

  /** Wirft, wenn der Chat gerade keine Nachricht annehmen kann. */
  private pruefeAnnahme(aufgabeId: string): aufgaben.AufgabeIntern {
    const aufgabe = aufgaben.holeAufgabe(this.db, aufgabeId);
    if (!aufgabe) throw new Fehler(404, "Aufgabe nicht gefunden");
    const wartend = this.entscheidungen.vonAufgabe(aufgabeId);
    if ((this.laufend.has(aufgabeId) && wartend.length === 0) || aufgabe.status === "eingereiht") {
      throw new Fehler(409, "Der Agent ist mit diesem Chat noch beschäftigt. Bitte warten oder abbrechen.");
    }
    return aufgabe;
  }

  /**
   * Angehängte Dateien in den Arbeitsordner des Chats legen und ihren Text auslesen (Office …).
   * Danach nimmNachrichtAn mit dem Ergebnis aufrufen.
   */
  async legeDateienAb(aufgabeId: string, dateien: { name: string; daten: Buffer }[]): Promise<Abgelegt[]> {
    this.pruefeAnnahme(aufgabeId);
    const ordner = this.arbeitsordner(aufgabeId);
    const abgelegt: Abgelegt[] = [];
    for (const datei of dateien) abgelegt.push(await legeDateiAb(ordner, datei.name, datei.daten));
    return abgelegt;
  }

  /**
   * Nimmt die Nachricht an und reiht sie für den Agenten ein. Kehrt sofort zurück;
   * was der Agent tut, kommt über die Live-Anzeige. `abgelegt`: angehängte Dateien (legeDateienAb) –
   * der Agent bekommt ihre Beschreibung und ihren Text hinter der Nachricht, Bilder als Bild.
   * `quelle` "sprache": vom Sprachassistenten übergeben – dann arbeitet der Agent mit seinem eigenen Modell (E-115).
   */
  nimmNachrichtAn(aufgabeId: string, text: string, abgelegt: Abgelegt[] = [], quelle: LaufQuelle = ""): void {
    const aufgabe = this.pruefeAnnahme(aufgabeId);
    // Den Einrichter spricht nur David selbst an – nicht der Sprachassistent für ihn (E-174)
    if (nurDirekt(aufgabe.agentId) && quelle !== "") throw new Fehler(403, "Der Einrichter nimmt nur Nachrichten an, die du selbst schreibst.");
    const wartend = this.entscheidungen.vonAufgabe(aufgabeId);

    this.benenneVorlaeufig(aufgabe, text || abgelegt.map((a) => a.datei.name).join(", "));
    this.melde(aufgabeId, {
      art: "nutzer_nachricht",
      text,
      ...(abgelegt.length > 0 ? { dateien: abgelegt.map((a) => a.datei) } : {}),
      ...(quelle ? { quelle } : {}),
    });
    const fuerAgent = [text, anhangsText(abgelegt)].filter(Boolean).join("\n\n");
    const bilder = abgelegt.flatMap((a) => (a.bild ? [a.bild] : []));

    // Wartet der Agent gerade auf David, ist die Nachricht die Antwort darauf: bei einer Rückfrage
    // die Antwort, bei einem Vorschlag der Änderungswunsch (E-54). Bilder gehen dann nicht als Bild mit –
    // sie liegen aber im Arbeitsordner, und der Text nennt sie.
    if (wartend.length > 0) {
      for (const nr of wartend) this.entscheide(nr, { art: "antwort", text: fuerAgent });
      return;
    }

    warteschlange.reiheEin(this.db, aufgabeId, this.mitRueckfrageBezug(aufgabeId, fuerAgent), false, bilder, quelle);
    this.setzeStatus(aufgabeId, "eingereiht");
    this.arbeiteWeiter();
  }

  /**
   * Hat der Agent im Chat eine Rückfrage gestellt, ist Davids nächste Nachricht die Antwort darauf.
   * Die Rückfrage gilt damit als beantwortet, und der Agent erfährt, worauf sich die Nachricht bezieht.
   */
  private mitRueckfrageBezug(aufgabeId: string, text: string): string {
    const offen = offeneRueckfragen(this.db, aufgabeId);
    if (offen.length === 0) return text;
    for (const nr of offen) schliesseAb(this.db, nr, { status: "beantwortet", antwort: text });
    // Läufe geplanter Aufgaben zählen im Postfach mit
    meldeUebersicht({ bereich: "postfach" });
    const nummern = offen.map((nr) => `#${nr}`).join(", ");
    return `Antwort auf deine Rückfrage ${nummern}:\n${text}`;
  }

  /**
   * David hat über einen Vorschlag oder eine Rückfrage entschieden, auf die der Agent im Chat wartet.
   * Der wartende Aufruf läuft sofort weiter. False, wenn niemand darauf wartet (dann erledigt der
   * Postfach-Dienst den Eintrag ohne wartenden Agenten).
   */
  entscheide(nr: number, entscheidung: NutzerEntscheidung): boolean {
    const wartend = this.entscheidungen.nimm(nr);
    if (!wartend) return false;
    const eintrag = holeEintrag(this.db, nr);
    const { aufgabeId } = wartend;

    if (entscheidung.art === "freigegeben") schliesseAb(this.db, nr, { status: "freigegeben" });
    else if (entscheidung.art === "verworfen") schliesseAb(this.db, nr, { status: "verworfen" });
    else {
      const status = eintrag?.art === "rueckfrage" ? "beantwortet" : "aenderung_angefordert";
      schliesseAb(this.db, nr, { status, antwort: entscheidung.text });
    }
    meldeUebersicht({ bereich: "postfach" });

    // Abgelehnt: Der Agent erfährt es als Ergebnis seines Aufrufs und macht ohne den Schritt weiter – im Chat
    // wie im Workflow (E-158). Anhalten geht über „Stopp“ (brecheAb), das hält die Sitzung selbst an.
    wartend.loese(entscheidung);
    // Hat der Agent mehrere Aufrufe gleichzeitig gestellt, wartet er ggf. noch auf die übrigen.
    if (this.laufend.has(aufgabeId)) this.setzeStatus(aufgabeId, this.wartetAufDavid(aufgabeId) ? "wartet" : "arbeitet");
    else this.aktualisiereStatus(aufgabeId);
    if (wartend.herkunftId !== aufgabeId && this.laufend.has(wartend.herkunftId)) {
      this.setzeStatus(wartend.herkunftId, "arbeitet");
    }
    return true;
  }

  /**
   * Wartet, bis David über den Eintrag entschieden hat. Bei Aufgaben eines Workflows, den ein Agent im
   * Chat gestartet hat, entscheidet David in diesem Chat (E-68) – dort zählt der Eintrag dann als offen.
   */
  warteAufEntscheidung(aufgabeId: string, nr: number): Promise<NutzerEntscheidung> {
    const ziel = this.entscheidungsOrt(aufgabeId);
    const entscheidung = this.entscheidungen.warte(nr, ziel, aufgabeId);
    this.setzeStatus(ziel, "wartet");
    if (ziel !== aufgabeId && this.laufend.has(aufgabeId)) this.setzeStatus(aufgabeId, "wartet");
    return entscheidung;
  }

  /**
   * Wo über Einträge dieser Aufgabe entschieden wird: im Chat, aus dem ihr Workflow kommt bzw. dessen
   * Orchestrator sie beauftragt hat – sonst bei ihr selbst.
   */
  entscheidungsOrt(aufgabeId: string): string {
    const aufgabe = aufgaben.holeAufgabe(this.db, aufgabeId);
    const chatId = aufgabe?.elternAufgabe ?? (aufgabe?.workflowLauf ? chatDesLaufs(this.db, aufgabe.workflowLauf) : null);
    return chatId && aufgaben.holeAufgabe(this.db, chatId) ? chatId : aufgabeId;
  }

  /** Der eigene Arbeitsordner der Aufgabe (<workspace>/aufgaben/<id>) – Grenze für ihre Datei-Werkzeuge. */
  arbeitsordner(aufgabeId: string): string {
    return arbeitsordnerDer(this.einstellungen.workspaceOrdner, aufgabeId);
  }

  /** Kennung des Laufs (eine Nachricht bis der Agent fertig ist), der gerade im Chat steckt – z. B. um Aufträge je Nachricht zu zählen. */
  aktuellerLauf(aufgabeId: string): string | null {
    return this.laeufe.get(aufgabeId)?.lauf ?? null;
  }

  /**
   * Was im Chat gerade live mitläuft (Text, Denken, Absicht, Verbrauch bisher). Null, wenn kein Lauf
   * darin steckt. Die Chat-Seite zeigt es beim Öffnen – so läuft ein Chat sichtbar weiter, während David
   * in einem anderen ist.
   */
  liveStand(aufgabeId: string): LiveStand | null {
    if (!this.laufend.has(aufgabeId)) return null;
    const stand = this.live.hole(aufgabeId) ?? { text: "", denken: "", absicht: "" };
    const lauf = this.laeufe.get(aufgabeId);
    const summe = lauf ? summeDesLaufs(this.db, lauf.lauf) : null;
    return { ...stand, verbrauch: summe && summe.aufrufe > 0 ? summe : null };
  }

  /** Ein noch unbenannter Chat heißt vorläufig wie der Anfang des Ersten, was David schreibt oder sagt. */
  private benenneVorlaeufig(aufgabe: aufgaben.AufgabeIntern, text: string): void {
    const titel = text.replace(/\s+/g, " ").trim().slice(0, 60);
    if (aufgabe.titel !== neuerTitel || !titel) return;
    aufgaben.setzeTitel(this.db, aufgabe.id, titel);
    meldeUebersicht({ bereich: "aufgaben" });
  }

  /**
   * Titel aus dem Gespräch mit dem Sprachassistenten: Wer im Chat nur spricht, ohne dass der Agent etwas
   * bekommt, soll trotzdem einen Titel sehen. `vonCopilot`: der Titel, den Copilot dem Gespräch gegeben
   * hat – er gilt nur, solange der Agent des Chats noch nie gearbeitet hat (sonst hat dessen Titel Vorrang).
   * Sonst ist es das erste Gesagte und gilt nur für einen noch unbenannten Chat.
   */
  benenneAusGespraech(aufgabeId: string, text: string, vonCopilot: boolean): void {
    const aufgabe = aufgaben.holeAufgabe(this.db, aufgabeId);
    if (!aufgabe || aufgabe.herkunft !== "chat") return;
    if (!vonCopilot) return this.benenneVorlaeufig(aufgabe, text);
    if (!aufgabe.sitzungId) this.uebernimmTitel(aufgabeId, text);
  }

  /**
   * Copilot hat dem Gespräch einen Titel gegeben (wie in Eclipse). Er ersetzt den vorläufigen aus dem
   * Anfang der ersten Nachricht. Unter-Chats behalten vorn den Namen des Agenten; Aufgaben von Workflows
   * (Lauf-Ansicht) und Läufe geplanter Aufgaben (Name und Zeitpunkt) behalten ihren Namen.
   */
  private uebernimmTitel(aufgabeId: string, roh: string): void {
    const aufgabe = aufgaben.holeAufgabe(this.db, aufgabeId);
    const titel = roh.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!aufgabe || !titel || aufgabe.workflowLauf !== null || aufgabe.herkunft === "geplant") return;
    const agent = aufgabe.herkunft === "auftrag" ? holeAgent(aufgabe.agentId) : null;
    const neu = agent ? `${agent.name} · ${titel}` : titel;
    if (neu === aufgabe.titel) return;
    aufgaben.setzeTitel(this.db, aufgabeId, neu);
    meldeUebersicht({ bereich: "aufgaben" });
  }

  private wartetAufDavid(aufgabeId: string): boolean {
    return this.entscheidungen.vonAufgabe(aufgabeId).length > 0;
  }

  /**
   * Fortsetzung nach einer Postfach-Aktion (Freigabe zum Weitermachen, Änderungswunsch, Antwort).
   * Was im Chat dazu erscheint, meldet der Postfach-Dienst selbst.
   */
  setzeFortAusPostfach(aufgabeId: string, text: string): void {
    warteschlange.reiheEin(this.db, aufgabeId, text, true);
    this.aktualisiereStatus(aufgabeId);
    this.arbeiteWeiter();
  }

  /** Hält den Agenten an oder nimmt die Aufgabe aus der Warteschlange. Im Verlauf bleibt ein Hinweis. */
  async brecheAb(aufgabeId: string): Promise<void> {
    // Beauftragte Agenten halten zuerst an – sonst arbeiten sie ohne ihren Auftraggeber weiter. Beim Chat
    // alle seine Aufträge (auch die des Sprachassistenten), bei einem beauftragten Orchestrator seine.
    const beauftragte = new Set([
      ...aufgaben.holeAuftraegeDesChats(this.db, aufgabeId).map((a) => a.id),
      ...this.ergaenzungen.flatMap((e) => e.beauftragteVon?.(aufgabeId) ?? []),
    ]);
    if (this.laufend.has(aufgabeId)) {
      this.melde(aufgabeId, { art: "abbruch", text: "Von dir abgebrochen." });
      for (const id of beauftragte) if (this.laufend.has(id)) await this.brecheAb(id);
      // Wartet ein Aufruf auf David, gilt er als verworfen – sonst bliebe er hängen. Auch Aufrufe dieser
      // Aufgabe, über die in einem anderen Chat entschieden wird (einzeln abgebrochener Agent, V-37).
      const wartend = new Set([...this.entscheidungen.vonAufgabe(aufgabeId), ...this.entscheidungen.vonHerkunft(aufgabeId)]);
      for (const nr of wartend) this.entscheide(nr, { art: "verworfen" });
      await this.sitzungen.get(aufgabeId)?.abbrechen();
      return;
    }
    for (const id of beauftragte) if (this.laufend.has(id)) await this.brecheAb(id);
    if (warteschlange.stehtAn(this.db, aufgabeId)) this.melde(aufgabeId, { art: "abbruch", text: "Aus der Warteschlange genommen." });
    warteschlange.entferne(this.db, aufgabeId);
    this.aktualisiereStatus(aufgabeId);
  }

  /**
   * Setzt den Status danach, was ansteht: eingereiht, wartet aufs Postfach oder bereit.
   * `sonst` gilt, wenn nichts mehr ansteht (z. B. "erledigt" nach der Freigabe zum Abschluss).
   * Während ein Lauf im Chat steckt, bestimmt der Lauf den Status; an seinem Ende wird neu bestimmt.
   */
  aktualisiereStatus(aufgabeId: string, sonst: AufgabenStatus = "bereit"): void {
    if (this.laufend.has(aufgabeId)) return;
    let status = sonst;
    if (warteschlange.stehtAn(this.db, aufgabeId)) status = "eingereiht";
    else if (hatOffeneFreigabeOderRueckfrage(this.db, aufgabeId)) status = "wartet";
    this.setzeStatus(aufgabeId, status);
  }

  async beenden(): Promise<void> {
    for (const sitzung of this.sitzungen.values()) await sitzung.trennen().catch(() => {});
    await this.laufzeit.beenden();
  }

  /** Startet alles aus der Warteschlange, was jetzt drankommen kann – jeden Chat für sich. */
  private arbeiteWeiter(): void {
    for (;;) {
      const naechste = warteschlange.nimmNaechste(this.db, this.laufend);
      if (!naechste) return;
      const aufgabe = aufgaben.holeAufgabe(this.db, naechste.aufgabeId);
      if (aufgabe) this.starteLauf(aufgabe, naechste.text, naechste.bilder, naechste.quelle);
    }
  }

  /** Startet den Lauf; das Versprechen ist erfüllt, wenn er fertig ist (Fehler stehen dann im Verlauf). */
  private starteLauf(aufgabe: aufgaben.AufgabeIntern, text: string, bilder: string[] = [], quelle: LaufQuelle = ""): Promise<void> {
    this.laufend.add(aufgabe.id);
    this.laeufe.set(aufgabe.id, { lauf: randomUUID(), agentId: aufgabe.agentId });
    this.setzeStatus(aufgabe.id, "arbeitet");
    return this.lasseAgentArbeiten(aufgabe, text, bilder, quelle)
      .catch((fehler) => this.melde(aufgabe.id, { art: "fehler", meldung: String(fehler?.message ?? fehler) }))
      .finally(() => {
        this.laufend.delete(aufgabe.id);
        this.meldeLaufVerbrauch(aufgabe.id);
        this.aktualisiereStatus(aufgabe.id);
        this.arbeiteWeiter();
      });
  }

  /**
   * Für Agenten und Orchestratoren in Workflows: schickt den Text an den Agenten der Aufgabe und wartet, bis er fertig
   * ist. Liefert seine letzte Antwort. Der Verlauf steht wie bei einem Chat in der Aufgabe.
   */
  async arbeiteAn(aufgabeId: string, text: string, bilder: string[] = []): Promise<SchrittAntwort> {
    const aufgabe = aufgaben.holeAufgabe(this.db, aufgabeId);
    if (!aufgabe) throw new Fehler(404, "Aufgabe nicht gefunden");
    if (nurDirekt(aufgabe.agentId)) throw new Fehler(403, "Den Einrichter kann kein Workflow und kein anderer Agent beauftragen.");
    if (this.istBeschaeftigt(aufgabeId)) throw new Fehler(409, "Der Agent arbeitet schon an dieser Aufgabe.");
    this.melde(aufgabeId, { art: "nutzer_nachricht", text });
    const vorher = holeEreignisse(this.db, aufgabeId).at(-1)?.nr ?? 0;
    await this.starteLauf(aufgabe, text, bilder);

    const neu = holeEreignisse(this.db, aufgabeId).filter((e) => e.nr > vorher);
    const antwort = neu.findLast((e) => e.art === "agent_nachricht");
    const fehler = neu.findLast((e) => e.art === "fehler");
    return {
      text: antwort?.art === "agent_nachricht" ? antwort.text : "",
      fehler: fehler?.art === "fehler" ? fehler.meldung : null,
      abgebrochen: aufgaben.holeAufgabe(this.db, aufgabeId)?.status === "abgebrochen" || neu.some((e) => e.art === "abbruch"),
    };
  }

  /** Nach einem Workflow-Schritt: Sitzung aus dem Speicher nehmen (bei Copilot hält sie sonst Ressourcen). Sie bleibt gespeichert. */
  async gibSitzungFrei(aufgabeId: string): Promise<void> {
    if (this.laufend.has(aufgabeId)) return;
    const sitzung = this.sitzungen.get(aufgabeId);
    this.sitzungen.delete(aufgabeId);
    await sitzung?.trennen().catch(() => {});
  }

  private async lasseAgentArbeiten(aufgabe: aufgaben.AufgabeIntern, text: string, bilder: string[], quelle: LaufQuelle): Promise<void> {
    const agent = this.agentDer(aufgabe);
    const { wahl, vomAgenten } = wahlFuerLauf(aufgabe, agent, quelle);
    const sitzung = await this.holeSitzung(aufgabe, wahl);
    // Sichtbar unter der Antwort, wenn nicht die Wahl des Chats gilt (E-114)
    this.melde(aufgabe.id, { art: "agent", agentId: agent.id, name: agent.name, ...(vomAgenten ? { modellVomAgenten: true } : {}) });
    // Was die Ergänzungen beitragen: im Projekt der Kontext einer neuen Sitzung bzw. ein geänderter Stand
    const neu = this.neuAufgebaut.delete(aufgabe.id);
    const beitraege = this.ergaenzungen.map((e) => e.vorNachricht?.(aufgabe, neu) ?? null).filter((b) => b !== null);
    // Was David inzwischen ohne den Agenten getan hat (z. B. Rückgängig), steht vor der Nachricht –
    // davor ggf. die Übergabenotiz, wenn die Sitzung neu ist.
    const hinweis = [aufgaben.nimmHinweiseFuerAgent(this.db, aufgabe.id), ...beitraege.map((b) => b.hinweis ?? "")].filter(Boolean).join("\n\n");
    const projekt = beitraege.map((b) => b.projekt ?? "").filter(Boolean).join("\n\n");
    const notiz = this.uebergaben.get(aufgabe.id) ?? "";
    this.uebergaben.delete(aufgabe.id);
    // Nichts geht unsichtbar an den Agenten: was die App mitschickt, steht im Chat unter Davids Nachricht
    if (hinweis || notiz || projekt) this.melde(aufgabe.id, { art: "mitgeschickt", hinweis, notiz, ...(projekt ? { projekt } : {}) });
    await sitzung.sende([notiz, hinweis && `[Hinweis der App: ${hinweis}]`, text].filter(Boolean).join("\n\n"), bilder);
  }

  /** Am Ende eines Laufs: was er verbraucht hat, klein unter der Antwort. */
  private meldeLaufVerbrauch(aufgabeId: string): void {
    const lauf = this.laeufe.get(aufgabeId);
    this.laeufe.delete(aufgabeId);
    if (!lauf) return;
    const summe = summeDesLaufs(this.db, lauf.lauf);
    if (summe.aufrufe > 0) this.melde(aufgabeId, { art: "lauf_verbrauch", ...summe });
  }

  /** Nimmt die offene Sitzung, setzt eine gespeicherte fort oder startet eine neue. */
  private async holeSitzung(aufgabe: aufgaben.AufgabeIntern, wahl: ModellWahl): Promise<AgentenSitzung> {
    // Agent, Modell oder Konfiguration geändert: Sitzung aus dem Speicher nehmen und mit den neuen
    // Einstellungen fortsetzen. Der Verlauf bleibt erhalten, weil die Sitzung gespeichert ist.
    // Das Modell kann je Lauf wechseln: im Chat die Wahl des Chats, vom Sprachassistenten das des Agenten.
    const wahlSchluessel = JSON.stringify(wahl);
    const andereWahl = this.sitzungen.has(aufgabe.id) && this.sitzungsWahl.get(aufgabe.id) !== wahlSchluessel;
    if (this.veraltet.delete(aufgabe.id) || andereWahl) {
      await this.sitzungen.get(aufgabe.id)?.trennen().catch(() => {});
      this.sitzungen.delete(aufgabe.id);
    }
    const offen = this.sitzungen.get(aufgabe.id);
    if (offen) return offen;

    const empfaenger = (ereignis: Ereignis) => this.melde(aufgabe.id, ereignis);
    const einstellungen = this.sitzungsEinstellungen(aufgabe, wahl);
    let sitzung: AgentenSitzung | null = null;
    if (aufgabe.sitzungId) {
      try {
        sitzung = await this.laufzeit.setzeFort(aufgabe.sitzungId, einstellungen, empfaenger);
      } catch (fehler) {
        // Weg 2 (V-10): neue Sitzung, und der Agent bekommt den bisherigen Verlauf als Notiz
        const grund = String((fehler as Error)?.message ?? fehler);
        const notiz = uebergabenotiz(holeEreignisse(this.db, aufgabe.id), grund);
        if (notiz) this.uebergaben.set(aufgabe.id, notiz);
        this.melde(aufgabe.id, {
          art: "hinweis",
          text: `Die bisherige Sitzung ließ sich nicht fortsetzen (${grund}). Der Agent arbeitet in einer neuen Sitzung weiter und bekommt den bisherigen Verlauf als Übergabenotiz.`,
        });
      }
    }
    sitzung ??= await this.laufzeit.starte(einstellungen, empfaenger);

    aufgaben.setzeSitzungId(this.db, aufgabe.id, sitzung.id);
    this.sitzungen.set(aufgabe.id, sitzung);
    this.neuAufgebaut.add(aufgabe.id);
    this.sitzungsWahl.set(aufgabe.id, wahlSchluessel);
    return sitzung;
  }

  /**
   * Nach Änderungen an Agenten, MCP-Servern, Regeln oder Instructions: Sitzungen ohne Lauf aus dem
   * Speicher nehmen; Sitzungen mit Lauf vor ihrem nächsten Lauf neu aufbauen. Die nächste Nachricht
   * setzt sie dann mit der neuen Konfiguration fort. (Regeln prüft das Gateway ohnehin bei jedem Aufruf neu.)
   */
  async konfigurationGeaendert(): Promise<void> {
    for (const [aufgabeId, sitzung] of this.sitzungen) {
      if (this.laufend.has(aufgabeId)) {
        this.veraltet.add(aufgabeId);
        continue;
      }
      this.sitzungen.delete(aufgabeId);
      await sitzung.trennen().catch(() => {});
    }
  }

  /** Die Skills des Agenten, der die Aufgabe bearbeitet – für Skript-Freigaben aus dem Postfach */
  skillsDerAufgabe(aufgabeId: string): ZugeordneterSkill[] {
    const aufgabe = aufgaben.holeAufgabe(this.db, aufgabeId);
    if (!aufgabe) return [];
    return skillsFuerSitzung(this.einstellungen.instructionsOrdner, this.agentDer(aufgabe).skills).zugeordnet;
  }

  /** Der Agent des Chats. Gibt es ihn nicht mehr, übernimmt der Standard-Agent. */
  private agentDer(aufgabe: aufgaben.AufgabeIntern) {
    const agent = holeAgent(aufgabe.agentId) ?? holeAgent(standardAgentId);
    if (!agent) throw new Error("Es gibt keinen Agenten. Die App legt den Standard-Agenten beim Start an – bitte neu starten.");
    return agent;
  }

  /** `wahl`: Modellwahl dieses Laufs (wahlFuerLauf) */
  private sitzungsEinstellungen(aufgabe: aufgaben.AufgabeIntern, wahl: ModellWahl): SitzungsEinstellungen {
    const aufgabeId = aufgabe.id;
    const agent = this.agentDer(aufgabe);
    // Freigaben und Rückfragen warten immer im Aufruf auf David (E-54). Eine Ablehnung beendet die Aufgabe
    // nicht – der Agent macht ohne den Schritt weiter (E-158).
    const arbeitsordner = this.arbeitsordner(aufgabeId);
    const probelauf = aufgabe.workflowLauf !== null && istProbelauf(this.db, aufgabe.workflowLauf);
    const kontext = {
      db: this.db,
      aufgabeId,
      melde: (ereignis: Ereignis) => this.melde(aufgabeId, ereignis),
      warteAufNutzer: (nr: number) => this.warteAufEntscheidung(aufgabeId, nr),
    };
    const ordner = this.einstellungen.instructionsOrdner;
    const skills = skillsFuerSitzung(ordner, agent.skills);
    // Text zum Workflow bzw. zum Auftrag; Tools wie ergebnis_melden, agent_beauftragen, workflow_starten
    const vorgaben = this.ergaenzungen.map((e) => e.sitzungsVorgaben?.(aufgabe) ?? null).find((v) => v !== null) ?? null;
    // Gilt immer, auch wenn die Vorgaben den Auftrag ersetzen – z. B. der Projektkontext
    const systemZusaetze = this.ergaenzungen.map((e) => e.systemZusatz?.(aufgabe) ?? null).filter(Boolean);
    const gesperrt = (adresse: ToolAdresse) =>
      this.ergaenzungen.some((e) => e.gesperrteTools?.(aufgabeId).includes(`${adresse.server}/${adresse.tool}`) ?? false);
    const umgebung = aufgaben.umgebungDer(this.db, aufgabeId);
    const gateway = new ToolGateway({ ...kontext, agentId: agent.id, gesperrt, umgebung, ...(probelauf ? { probelauf } : {}) });
    const zusatz = this.ergaenzungen.flatMap((e) => e.zusatzWerkzeuge(aufgabe, gateway));
    // Stand vor der ersten Änderung merken – für Vorher/Nachher in der Spalte rechts im Chat
    const vorSchreiben = (pfad: string) => {
      const relativ = merkeVorher(this.db, aufgabeId, arbeitsordner, pfad);
      if (relativ) this.melde(aufgabeId, { art: "datei_geaendert", pfad: relativ });
    };
    return {
      agentName: agent.name,
      // Zugeordnete Instructions hängen hinter dem Auftrag – so sind sie eindeutig drin (auch in der Simulation sichtbar).
      auftrag: [
        ...(vorgaben?.ersetzeAuftrag ? [vorgaben.systemText] : [agent.auftrag, instructionsText(ordner, agent.instructions), vorgaben?.systemText]),
        ...systemZusaetze,
      ]
        .filter(Boolean)
        .join("\n\n"),
      modell: wahl.modell,
      denkaufwand: wahl.denkaufwand,
      kontext: wahl.kontext,
      // Jede Aufgabe für sich – gleichzeitig arbeitende Chats und Agenten teilen keine Dateien
      workspaceOrdner: arbeitsordner,
      mcpServer: holeAlleServer().filter((s) => agent.mcpServer.includes(s.schluessel)),
      gateway,
      // skript_ausfuehren nur, wenn der Agent Skills mit Skripten hat und es nicht verboten ist.
      // Die eingebauten Werkzeuge (auch die Projekt-Werkzeuge aus zusatz) nach den Regeln des Agenten (E-162).
      plattformTools: [
        ...mitRegeln([...erstellePlattformTools({ ...kontext, arbeitsordner, vorSchreiben }), ...zusatz], gateway),
        ...erstelleSkriptWerkzeug({ skills: skills.zugeordnet, gateway, arbeitsordner }),
      ],
      skillOrdner: skills.ordner,
      abgeschalteteSkills: skills.abgeschaltet,
      skillLeseOrdner: skills.zugeordnet.map((s) => s.ordner),
      vorSchreiben,
    };
  }

  /** Füllstand des Context Windows aus dem letzten Lauf; null, solange Copilot seit dem Start nichts gemeldet hat */
  kontextStand(aufgabeId: string): KontextStand | null {
    return this.kontextStaende.get(aufgabeId) ?? null;
  }

  private setzeStatus(aufgabeId: string, status: AufgabenStatus): void {
    aufgaben.setzeStatus(this.db, aufgabeId, status);
    this.melde(aufgabeId, { art: "status", status });
    meldeUebersicht({ bereich: "aufgaben" });
    for (const ergaenzung of this.ergaenzungen) ergaenzung.statusGeaendert?.(aufgabeId, status);
  }

  /**
   * Der Ablauf-Baum (V-36) zeigt, was Agenten in Workflows und beauftragte Agenten im Chat tun. Ihre
   * Ereignisse gehen an ihre eigene Aufgabe; Lauf-Ansicht und Chat erfahren hier, dass sie neu laden sollen.
   */
  private meldeAblauf(aufgabeId: string): void {
    const aufgabe = aufgaben.holeAufgabe(this.db, aufgabeId);
    if (aufgabe?.workflowLauf) meldeUebersicht({ bereich: "ablauf", lauf: aufgabe.workflowLauf });
    else if (aufgabe?.herkunft === "auftrag" && aufgabe.elternAufgabe) meldeUebersicht({ bereich: "ablauf", chat: aufgabe.elternAufgabe });
  }

  /** Speichert das Ereignis (wenn nötig) und zeigt es live an. */
  melde(aufgabeId: string, ereignis: Ereignis): void {
    if (ereignis.art === "titel") return this.uebernimmTitel(aufgabeId, ereignis.titel);
    if (ereignis.art === "kontext") this.kontextStaende.set(aufgabeId, { aktuell: ereignis.aktuell, grenze: ereignis.grenze });
    // Verbrauch eines Modellaufrufs: in die eigene Tabelle. Live gehen die Summe des laufenden Laufs an
    // den Chat und ein Hinweis an Verbrauchsseite und Ablauf-Baum; die Summe im Verlauf kommt am Ende des Laufs.
    if (ereignis.art === "verbrauch") {
      const { art: _art, ...werte } = ereignis;
      const lauf = this.laeufe.get(aufgabeId);
      const agentId = lauf?.agentId ?? aufgaben.holeAufgabe(this.db, aufgabeId)?.agentId ?? standardAgentId;
      speichereVerbrauch(this.db, { ...werte, aufgabeId, agentId, lauf: lauf?.lauf ?? "ohne-lauf" });
      for (const ergaenzung of this.ergaenzungen) ergaenzung.verbrauchGemeldet?.(aufgabeId);
      if (lauf) verteile(aufgabeId, { art: "verbrauch_bisher", ...summeDesLaufs(this.db, lauf.lauf) });
      meldeUebersicht({ bereich: "verbrauch" });
      this.meldeAblauf(aufgabeId);
      return;
    }
    // Ein inzwischen gelöschter Chat bekommt nichts mehr gespeichert (z. B. Ende einer Freigabe).
    if (sollGespeichertWerden(ereignis) && aufgaben.holeAufgabe(this.db, aufgabeId)) speichereEreignis(this.db, aufgabeId, ereignis);
    this.live.nimmAuf(aufgabeId, ereignis);
    verteile(aufgabeId, ereignis);
    if (ablaufRelevant.has(ereignis.art)) this.meldeAblauf(aufgabeId);
    if (ereignis.art === "postfach") {
      meldeUebersicht({ bereich: "postfach" });
      // Eintrag eines Workflows aus einem Chat: Die Karte erscheint auch in diesem Chat (E-68).
      const ort = this.entscheidungsOrt(aufgabeId);
      if (ort !== aufgabeId) this.melde(ort, ereignis);
    }
  }
}
