// Verbindet das Sprechen im Chat mit Modellen, Agent, Laufzeit und Chat (E-112). Ein Gespräch gehört zu
// einem Chat: Der Sprachassistent redet selbst, gibt Arbeit an den Agenten des Chats weiter und bekommt
// bei jedem Statuswechsel des Chats eine Meldung (fertig, wartet auf Freigabe), die er ansagt. Darf er
// beauftragen (E-118), erteilt er Aufträge im Chat und bekommt deren Ergebnis ebenfalls als Meldung.
// Gespräche liegen nur im Speicher – im Chat bleibt, was an den Agenten ging und was er geantwortet hat.
// Der Verbrauch wird gespeichert (Seite „Verbrauch“, Agent „Sprachassistent“).
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { AufgabenStatus, Ereignis, Pruefung, SprachAgentInfo, SprachEreignis, SprachStatus } from "../../gemeinsam/typen.ts";
import type { ChatAuftraege } from "../beauftragung/chat-auftraege.ts";
import type { ChatDienst } from "../chat/chat-dienst.ts";
import { aendereAgent, holeAgent } from "../datenbank/agenten.ts";
import * as aufgaben from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { speichereVerbrauch } from "../datenbank/verbrauch.ts";
import type { Einstellungen } from "../einstellungen.ts";
import { Fehler } from "../fehler.ts";
import { ToolGateway } from "../gateway/gateway.ts";
import { instructionsText } from "../instructions/instructions-ordner.ts";
import type { AgentenLaufzeit, AgentenSitzung, SitzungsEinstellungen } from "../laufzeit/laufzeit.ts";
import type { PostfachDienst } from "../postfach/postfach-dienst.ts";
import { ladeBausteine, type Bausteine } from "./bausteine.ts";
import { Gespraech } from "./gespraech.ts";
import { ModellLader } from "./modelle.ts";
import { chatRegeln, schnellesModell, sprachAgentId } from "./sprach-agent.ts";
import { erstelleSprachWerkzeuge, letzteAntwort, offeneEintraegeText, sprachAuftragsWerkzeug, sprachWerkzeugInfos, standText } from "./sprach-werkzeuge.ts";

/** Merker in app_einstellungen: Das schnelle Modell wurde einmal vorgeschlagen, danach entscheidet David. */
const modellVorgeschlagen = "sprache.modellVorgeschlagen";

interface GespraechsEintrag {
  gespraech: Gespraech;
  /** Der Chat, zu dem das Gespräch gehört */
  aufgabeId: string;
  /** Letzter bekannter Status des Chats – für die Meldung „fertig“ */
  chatStatus: AufgabenStatus;
  /**
   * Hat der Agent des Chats seit der letzten Meldung gearbeitet? Nur dann ist „fertig“ seine Meldung –
   * wartet und endet nur ein Auftrag des Sprachassistenten, kommt dessen Ergebnis eigens.
   */
  agentArbeitete: boolean;
  /** Freigaben und Rückfragen, die schon angesagt wurden */
  angesagt: Set<string>;
  sitzung: AgentenSitzung | null;
  /** Woraus die Sitzung gebaut wurde – ändert es sich, wird sie mit den neuen Einstellungen fortgesetzt */
  stand: string;
  /** Die Sitzung meldet an diese Stelle; jede Runde setzt ihren eigenen Empfänger */
  empfaenger: (ereignis: Ereignis) => void;
  /** Sitzungen werden nacheinander aufgebaut, nie zwei gleichzeitig */
  bau: Promise<unknown>;
  /** Offene Browser-Fenster (Server-Sent Events) */
  abonnenten: Set<(ereignis: SprachEreignis) => void>;
}

export class SprachDienst {
  private db: Datenbank;
  private laufzeit: AgentenLaufzeit;
  private einstellungen: Einstellungen;
  private lader: ModellLader;
  private modellOrdner: string;
  private bausteine: Promise<Bausteine> | null = null;
  private ladeFehler: string | null = null;
  private gespraeche = new Map<string, GespraechsEintrag>();
  private chat: ChatDienst;
  private postfach: PostfachDienst;
  private auftraege: ChatAuftraege;

  constructor(db: Datenbank, laufzeit: AgentenLaufzeit, einstellungen: Einstellungen, chat: ChatDienst, postfach: PostfachDienst, auftraege: ChatAuftraege) {
    this.db = db;
    this.laufzeit = laufzeit;
    this.einstellungen = einstellungen;
    this.chat = chat;
    this.postfach = postfach;
    this.auftraege = auftraege;
    this.modellOrdner = path.join(einstellungen.datenOrdner, "modelle");
    this.lader = new ModellLader(this.modellOrdner);
    // Statuswechsel der Chats: fertig oder wartet auf David → der Sprachassistent sagt es an
    chat.ergaenze({ zusatzWerkzeuge: () => [], statusGeaendert: (aufgabeId, status) => this.chatStatusGeaendert(aufgabeId, status) });
  }

  /** Beim Start: Fehlende Modelle im Hintergrund laden. Klappt es nicht, steht der Grund auf der Seite. */
  ladeModelleImHintergrund(): void {
    if (this.lader.alleVorhanden()) return;
    console.log(`Sprechen: lade fehlende Modelle nach ${this.modellOrdner} …`);
    void this.lader.ladeFehlende().then(() => {
      const fehler = this.lader.staende().filter((m) => m.fehler);
      if (fehler.length === 0) console.log("Sprechen: Modelle sind da.");
      else for (const m of fehler) console.log(`Sprechen: ${m.titel} – ${m.fehler}`);
    });
  }

  ladeModelle(): void {
    this.ladeFehler = null;
    void this.lader.ladeFehlende();
  }

  status(): SprachStatus {
    const modelle = this.lader.staende();
    return {
      modelle,
      bereit: modelle.every((m) => m.zustand === "vorhanden") && !this.ladeFehler,
      fehler: this.ladeFehler,
      modellOrdner: this.modellOrdner,
      agent: holeAgent(this.db, sprachAgentId)!,
    };
  }

  /** Für die Einrichtungsseite */
  pruefung(): Pruefung {
    const status = this.status();
    const fehlend = status.modelle.filter((m) => m.zustand !== "vorhanden");
    if (status.fehler) return { titel: "Sprechen", ok: false, text: status.fehler, hinweis: "Details im Chat über das Mikrofon unten im Eingabefeld." };
    if (fehlend.length === 0) return { titel: "Sprechen", ok: true, text: `Modelle für Erkennung und Stimme liegen in ${status.modellOrdner}.` };
    const laedt = fehlend.some((m) => m.zustand === "laedt" || m.zustand === "entpackt");
    return {
      titel: "Sprechen",
      ok: laedt ? null : false,
      text: `${laedt ? "Wird geladen" : "Es fehlen"}: ${fehlend.map((m) => m.titel).join(", ")}.`,
      hinweis: "Im Chat über das Mikrofon lässt sich das Laden neu starten; dort steht auch, wie es von Hand geht.",
    };
  }

  /**
   * Neues Gespräch im Chat: lädt beim ersten Mal die Modelle in den Speicher (ein paar Sekunden).
   * `modellGesetzt`: Hat die App dabei ein schnelles Modell eingetragen, steht es hier – das Panel zeigt es an.
   */
  async neuesGespraech(aufgabeId: string): Promise<{ id: string; modellGesetzt: string | null }> {
    const chat = aufgaben.holeAufgabe(this.db, aufgabeId);
    if (!chat) throw new Fehler(404, "Chat nicht gefunden.");
    if (!this.lader.alleVorhanden()) throw new Fehler(409, "Die Modelle für Erkennung und Stimme fehlen noch.");
    const bausteine = await this.holeBausteine();
    const modellGesetzt = await this.schlageModellVor();

    const id = randomUUID();
    const eintrag: GespraechsEintrag = {
      gespraech: undefined!,
      aufgabeId,
      chatStatus: chat.status,
      agentArbeitete: chat.status === "arbeitet",
      angesagt: new Set(),
      sitzung: null,
      stand: "",
      empfaenger: () => {},
      bau: Promise.resolve(),
      abonnenten: new Set(),
    };
    eintrag.gespraech = new Gespraech(id, {
      erkenner: bausteine.erkenner,
      sprecher: bausteine.sprecher,
      sprachende: bausteine.erstelleSprachende(),
      sitzung: (empfaenger) => this.sitzungFuer(id, eintrag, empfaenger),
      melde: (ereignis) => {
        // Das erste Gesagte benennt einen noch unbenannten Chat (wie die erste getippte Nachricht)
        if (ereignis.art === "erkannt" && ereignis.text.trim()) this.chat.benenneAusGespraech(aufgabeId, ereignis.text, false);
        for (const abonnent of eintrag.abonnenten) abonnent(ereignis);
      },
      verbrauch: (ereignis, runde) => {
        const { art: _art, ...werte } = ereignis;
        speichereVerbrauch(this.db, { ...werte, aufgabeId: `sprache-${id}`, agentId: sprachAgentId, lauf: `sprache-${id}-${runde}` });
      },
      kontext: () => standText(this.db, aufgabeId),
    });
    this.gespraeche.set(id, eintrag);
    // Sitzung gleich aufbauen, damit die erste Antwort nicht darauf warten muss. Ein Fehler
    // (z. B. Copilot nicht angemeldet) zeigt sich bei der ersten Runde.
    this.sitzungFuer(id, eintrag, () => {}).catch(() => {});
    return { id, modellGesetzt };
  }

  abonniere(id: string, abonnent: (ereignis: SprachEreignis) => void): () => void {
    const eintrag = this.gespraeche.get(id);
    if (!eintrag) throw new Fehler(404, "Gespräch nicht gefunden");
    eintrag.abonnenten.add(abonnent);
    return () => eintrag.abonnenten.delete(abonnent);
  }

  gespraech(id: string): Gespraech {
    const eintrag = this.gespraeche.get(id);
    if (!eintrag) throw new Fehler(404, "Gespräch nicht gefunden – bitte neu starten.");
    return eintrag.gespraech;
  }

  /** Was der Sprachassistent fest dazubekommt – für die Agenten-Seite. Muss zu chatStatusGeaendert passen. */
  static agentInfo(): SprachAgentInfo {
    return {
      werkzeuge: sprachWerkzeugInfos(),
      // Mit der Regel zu agent_beauftragen – die gilt nur, wenn er beauftragen darf (steht auf der Seite dabei)
      regeln: chatRegeln("{agent}", true),
      ersteAeusserung:
        "Vor die erste Äußerung eines Gesprächs setzt die App den Stand des Chats: Status des Agenten, offene Freigaben und Rückfragen mit Nummer, die letzte Aufgabe und die letzte Antwort.",
      meldungen: [
        "Der Agent des Chats wartet auf eine Freigabe oder hat eine Rückfrage (je Eintrag einmal) – auch ein Agent, den der Sprachassistent beauftragt hat.",
        "Der Agent ist fertig (mit seiner letzten Antwort zum Zusammenfassen).",
        "Der Agent wurde abgebrochen.",
        "Ein Auftrag, den der Sprachassistent mit agent_beauftragen erteilt hat, ist zu Ende (mit dem Ergebnis zum Zusammenfassen).",
      ],
    };
  }

  /**
   * Der Chat eines Gesprächs hat seinen Status gewechselt. Wartet der Agent auf David, sagt der
   * Sprachassistent an, worum es geht; ist er fertig, fasst er die Antwort zusammen.
   */
  private chatStatusGeaendert(aufgabeId: string, status: AufgabenStatus): void {
    for (const eintrag of this.gespraeche.values()) {
      if (eintrag.aufgabeId !== aufgabeId) continue;
      const vorher = eintrag.chatStatus;
      eintrag.chatStatus = status;
      if (status === "arbeitet") eintrag.agentArbeitete = true;
      if (status === "wartet") {
        const neu = offeneEintraegeText(this.db, aufgabeId).filter((text) => !eintrag.angesagt.has(text));
        if (neu.length === 0) continue;
        for (const text of neu) eintrag.angesagt.add(text);
        eintrag.gespraech.meldeApp(
          `Der Agent wartet auf eine Entscheidung des Nutzers:\n${neu.join("\n")}\nSag kurz, worum es geht, und frag, wie er entscheidet.`,
          neu.some((t) => t.startsWith("Rückfrage")) ? "Der Agent hat eine Rückfrage" : "Der Agent wartet auf deine Freigabe",
        );
      } else if ((status === "bereit" || status === "erledigt" || status === "abgebrochen") && (vorher === "arbeitet" || vorher === "wartet") && eintrag.agentArbeitete) {
        eintrag.agentArbeitete = false;
        const antwort = letzteAntwort(this.db, aufgabeId);
        const was = status === "abgebrochen" ? "wurde abgebrochen" : "ist fertig";
        eintrag.gespraech.meldeApp(
          `Der Agent ${was}.${antwort ? ` Seine letzte Antwort im Chat:\n${antwort}\n\nFasse sie in ein bis drei gesprochenen Sätzen zusammen.` : ""}`,
          `Der Agent ${was}`,
        );
      }
    }
  }

  /** Beendet das Gespräch und löscht seine Sitzung: Gespräche werden nicht aufgehoben. */
  async beende(id: string): Promise<void> {
    const eintrag = this.gespraeche.get(id);
    if (!eintrag) return;
    this.gespraeche.delete(id);
    await eintrag.gespraech.beende();
    if (eintrag.sitzung) {
      await eintrag.sitzung.trennen().catch(() => {});
      await this.laufzeit.loescheSitzung(eintrag.sitzung.id).catch(() => {});
    }
  }

  async beendeAlle(): Promise<void> {
    for (const id of [...this.gespraeche.keys()]) await this.beende(id);
  }

  private holeBausteine(): Promise<Bausteine> {
    if (!this.bausteine) {
      this.bausteine = ladeBausteine(this.modellOrdner).catch((fehler: Error) => {
        this.bausteine = null;
        this.ladeFehler = `Erkennung oder Stimme ließen sich nicht laden: ${fehler.message}`;
        throw new Fehler(500, this.ladeFehler);
      });
    }
    return this.bausteine;
  }

  /** Beim ersten Gespräch: schnelles Modell eintragen, wenn der Agent noch auf „automatisch“ steht. Gibt das Modell zurück. */
  private async schlageModellVor(): Promise<string | null> {
    const bekannt = this.db.prepare(`SELECT 1 FROM app_einstellungen WHERE schluessel = ?`).get(modellVorgeschlagen);
    if (bekannt) return null;
    const agent = holeAgent(this.db, sprachAgentId)!;
    const wahl = agent.modellWahl.modell ? null : schnellesModell(await this.laufzeit.modelle().catch(() => []));
    if (wahl) aendereAgent(this.db, agent.id, { ...agent, modellWahl: wahl });
    this.db.prepare(`INSERT INTO app_einstellungen (schluessel, wert) VALUES (?, 'true')`).run(modellVorgeschlagen);
    return wahl?.modell ?? null;
  }

  /**
   * Die Sitzung des Gesprächs. Hat David Modell oder Auftrag geändert, wird sie mit den neuen
   * Einstellungen fortgesetzt – wie im Chat bleibt der Gesprächsverlauf dabei erhalten.
   */
  private sitzungFuer(id: string, eintrag: GespraechsEintrag, empfaenger: (ereignis: Ereignis) => void): Promise<AgentenSitzung> {
    eintrag.empfaenger = empfaenger;
    const sitzung = eintrag.bau.then(() => this.baueSitzung(id, eintrag));
    eintrag.bau = sitzung.catch(() => {});
    return sitzung;
  }

  private async baueSitzung(id: string, eintrag: GespraechsEintrag): Promise<AgentenSitzung> {
    const einstellungen = this.sitzungsEinstellungen(id, eintrag);
    // Auch die Werkzeuge: Ändert David „Darf beauftragen“, kommt agent_beauftragen dazu oder ändert seine Liste
    const werkzeuge = einstellungen.plattformTools.map((w) => [w.name, w.beschreibung]);
    const stand = JSON.stringify([einstellungen.auftrag, einstellungen.modell, einstellungen.denkaufwand, einstellungen.kontext, werkzeuge]);
    if (eintrag.sitzung && eintrag.stand === stand) return eintrag.sitzung;

    const weiterleiten = (ereignis: Ereignis) => {
      // Den Titel, den Copilot dem Gespräch gibt, bekommt der Chat – solange dessen Agent noch nicht gearbeitet hat
      if (ereignis.art === "titel") return this.chat.benenneAusGespraech(eintrag.aufgabeId, ereignis.titel, true);
      eintrag.empfaenger(ereignis);
    };
    const alte = eintrag.sitzung;
    eintrag.sitzung = null;
    if (alte) await alte.trennen().catch(() => {});
    eintrag.sitzung = alte
      ? await this.laufzeit.setzeFort(alte.id, einstellungen, weiterleiten)
      : await this.laufzeit.starte(einstellungen, weiterleiten);
    eintrag.stand = stand;
    return eintrag.sitzung;
  }

  /** Ein Auftrag des Sprachassistenten ist zu Ende: Er sagt das Ergebnis an. */
  private auftragZuEnde(eintrag: GespraechsEintrag, agentName: string, nr: number, ausgang: { erfolgreich: boolean; text: string }): void {
    if (!this.gespraeche.has(eintrag.gespraech.id)) return;
    const text = ausgang.text.length > 2500 ? `${ausgang.text.slice(0, 2500)} …` : ausgang.text;
    eintrag.gespraech.meldeApp(
      `Dein Auftrag #${nr} an ${agentName} ist zu Ende${ausgang.erfolgreich ? "" : " – nicht erfolgreich"}:\n${text}\n\nFasse es in ein bis drei gesprochenen Sätzen zusammen.`,
      `Auftrag an ${agentName} ${ausgang.erfolgreich ? "ist fertig" : "ist nicht gelungen"}`,
    );
  }

  private sitzungsEinstellungen(id: string, eintrag: GespraechsEintrag): SitzungsEinstellungen {
    const agent = holeAgent(this.db, sprachAgentId)!;
    const wahl = agent.modellWahl;
    const kontext = { db: this.db, agentId: agent.id, aufgabeId: `sprache-${id}`, melde: () => {} };
    const chat = aufgaben.holeAufgabe(this.db, eintrag.aufgabeId);
    const chatAgent = chat ? holeAgent(this.db, chat.agentId) : null;
    const werkzeuge = erstelleSprachWerkzeuge({
      db: this.db,
      chat: this.chat,
      postfach: this.postfach,
      aufgabeId: eintrag.aufgabeId,
    });
    const beauftragen = sprachAuftragsWerkzeug({
      db: this.db,
      auftraege: this.auftraege,
      aufgabeId: eintrag.aufgabeId,
      runde: () => eintrag.gespraech.aktuelleRunde,
      ergebnis: (agentName, nr, ausgang) => this.auftragZuEnde(eintrag, agentName, nr, ausgang),
    });
    if (beauftragen) werkzeuge.push(beauftragen);
    return {
      agentName: agent.name,
      auftrag: [
        agent.auftrag,
        instructionsText(this.einstellungen.instructionsOrdner, agent.instructions),
        chatRegeln(chatAgent?.name ?? "Agent", beauftragen !== null),
      ]
        .filter(Boolean)
        .join("\n\n"),
      modell: wahl.modell,
      denkaufwand: wahl.modell ? wahl.denkaufwand : "",
      kontext: wahl.modell ? wahl.kontext : "standard",
      workspaceOrdner: this.einstellungen.workspaceOrdner,
      mcpServer: [],
      gateway: new ToolGateway(kontext),
      plattformTools: werkzeuge,
      skillOrdner: [],
      abgeschalteteSkills: [],
      skillLeseOrdner: [],
      nurGespraech: true,
    };
  }
}
