// Verwaltet die Läufe: starten (manuell, durch einen Agenten, nach Zeitplan), abbrechen, fortsetzen,
// Credit- und Zeitlimit (E-69). Verbindet die Engine mit Chat und Postfach:
// - Agenten und Orchestratoren eines Laufs sind Aufgaben und laufen über den Chat-Dienst. Ihre
//   Freigaben und Rückfragen erledigt David im Chat, wenn ein Agent den Workflow dort gestartet hat,
//   sonst im Postfach (E-68). Gewartet wird im Tool-Aufruf; es wartet nur die betroffene Aufgabe.
// - Nach einem Neustart sind laufende Läufe „unterbrochen“. Ihre offenen Freigaben bleiben bestehen;
//   „Fortsetzen“ macht in denselben Sitzungen weiter und wartet wieder darauf.
// - Agenten bekommen die Tools workflow_starten und workflow_stand.
// - Probelauf: Jedes verändernde Tool braucht in diesem Lauf eine Freigabe (Gateway); Workflows, die
//   ein Agent darin startet, sind ebenfalls Probeläufe.
// - Abbrechen einzeln (V-37): ein Auftrag (der Orchestrator macht weiter), ein Element (der Stapel läuft
//   weiter) oder ein ganzer Baustein (der Lauf endet als fehlgeschlagen und lässt sich fortsetzen).
// - Wiederholen: Fehlgeschlagene und abgebrochene Elemente eines Stapels laufen neu, danach alle
//   Bausteine dahinter.
// - Statuswechsel (wartet, fertig) gehen live an die Oberfläche – für Benachrichtigungen.
import { knotenMitId, nachfolger } from "../../gemeinsam/workflow/graph.ts";
import { AufbauFehler, pruefeStartEingaben, pruefeWorkflow, startVon } from "../../gemeinsam/workflow/pruefen.ts";
import type { AufgabenStatus } from "../../gemeinsam/typen.ts";
import type { BuilderUmgebung, ErgebnisAbschnitt, LaufAusloeser, LaufStatus, WorkflowInfo } from "../../gemeinsam/workflow/typen.ts";
import type { ChatDienst, ChatErgaenzung, SitzungsVorgaben } from "../chat/chat-dienst.ts";
import { meldeUebersicht } from "../chat/live-verteiler.ts";
import { nurDirekt } from "../../gemeinsam/einrichter.ts";
import { holeAgent, holeAlleAgenten } from "../agenten/agenten-ordner.ts";
import { holeAufgabe, holeAlleAufgaben, type AufgabeIntern } from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeEintraegeDesLaufs, offeneStatus, schliesseAb } from "../datenbank/postfach.ts";
import { credits, summeDesWorkflowLaufs } from "../datenbank/verbrauch.ts";
import * as laeufe from "../datenbank/workflow-laeufe.ts";
import { Fehler } from "../fehler.ts";
import type { McpAufrufer } from "../mcp/mcp-aufrufer.ts";
import type { NutzerEntscheidung } from "../postfach/entscheidungen.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";
import { workflowWerkzeuge } from "./agenten-werkzeuge.ts";
import type { AblaufUmgebung, AufgabenVorbereitung } from "./ausfuehrer/gemeinsam.ts";
import { ergebnisAlsText } from "./ausfuehrer/output.ts";
import { Motor } from "./motor.ts";
import { leseWorkflow, listeWorkflows } from "./workflow-ordner.ts";
import type { ZeitsteuerungsQuelle } from "../zeitsteuerung/zeitsteuerung.ts";

/** Wie tief Workflows einander über Agenten starten dürfen – gegen Endlosschleifen (A startet B startet A …) */
const maxTiefe = 5;

export interface StartAngaben {
  ausloeser: LaufAusloeser;
  /** Chat oder Aufgabe in einem anderen Lauf, aus der ein Agent den Workflow startet */
  aufruferAufgabeId?: string;
  /** Der Agent wartet nicht und bekommt im Chat eine Nachricht, wenn der Lauf fertig ist (E-71) */
  benachrichtigen?: boolean;
  /** Jedes verändernde Tool braucht eine Freigabe (nur beim manuellen Start wählbar) */
  probelauf?: boolean;
}

interface AktiverLauf {
  /** Gesetzt, sobald der Lauf abgebrochen werden soll */
  abbruch: string | null;
  ende: Promise<laeufe.LaufIntern>;
  uhr: NodeJS.Timeout | null;
  name: string;
  /** Zuletzt gemeldeter Status – gemeldet wird nur ein Wechsel */
  gemeldet: LaufStatus;
  /** Bausteine, die David angehalten hat (V-37) */
  gestoppt: Set<string>;
}

export class WorkflowDienst implements AblaufUmgebung, ChatErgaenzung {
  readonly db: Datenbank;
  readonly aufrufer: McpAufrufer;
  readonly chat: ChatDienst;
  readonly ordner: string;
  private aktiv = new Map<number, AktiverLauf>();
  /** Aufgaben, die gerade für einen Lauf arbeiten: was ihre Sitzung bekommt */
  private aufgaben = new Map<string, AufgabenVorbereitung>();

  constructor(db: Datenbank, ordner: string, chat: ChatDienst, aufrufer: McpAufrufer) {
    this.db = db;
    this.ordner = ordner;
    this.chat = chat;
    this.aufrufer = aufrufer;
    chat.ergaenze(this);
  }

  /**
   * Nach dem Start der App: Was beim Beenden lief oder wartete, ist unterbrochen. Offene Freigaben und
   * Rückfragen bleiben bestehen – sie sind der gespeicherte Stand, an dem „Fortsetzen“ weitermacht.
   */
  raeumeNachNeustartAuf(): void {
    for (const lauf of laeufe.holeOffeneLaeufe(this.db)) {
      laeufe.brecheOffeneSchritteAb(this.db, lauf.nr, "Unterbrochen: Die App wurde beendet.");
      const offen = holeEintraegeDesLaufs(this.db, lauf.nr).filter((e) => e.art !== "meldung" && offeneStatus.includes(e.status)).length;
      laeufe.beendeLauf(
        this.db,
        lauf.nr,
        "unterbrochen",
        null,
        "Die App wurde beendet, während der Lauf lief. „Fortsetzen“ macht bei den unterbrochenen Bausteinen weiter; Fertiges wird nicht wiederholt." +
          (offen > 0 ? ` ${offen} offene Freigabe(n) oder Rückfrage(n) bleiben bestehen und warten nach dem Fortsetzen wieder auf dich.` : ""),
      );
    }
  }

  // -------------------------------------------------------------------------------------------
  // Umgebung für Builder und Prüfung
  // -------------------------------------------------------------------------------------------

  /** Agenten mit kurzer Beschreibung und wen sie beauftragen dürfen – was der Builder kennen muss. */
  umgebung(): BuilderUmgebung {
    // Den Einrichter kann kein Workflow einsetzen (E-174) – der Builder bietet ihn nicht an, die Prüfung meldet ihn als unbekannt
    const agenten = holeAlleAgenten().filter((a) => !nurDirekt(a.id)).map((a) => ({
      id: a.id,
      name: a.name,
      beschreibung: a.auftrag.replace(/\s+/g, " ").trim().slice(0, 200),
      beauftragt: a.beauftragt,
      maxAuftraege: a.maxAuftraege,
    }));
    return { agenten };
  }

  liste(): WorkflowInfo[] {
    const umgebung = this.umgebung();
    const agenten = holeAlleAgenten();
    return listeWorkflows(this.ordner).map(({ id, definition, fehler, inkompatibel }) => {
      const letzter = laeufe.holeLaeufe(this.db, id, 1)[0];
      return {
        id,
        definition,
        fehler,
        inkompatibel,
        befunde: definition ? pruefeWorkflow(definition, umgebung) : [],
        agenten: agenten.filter((a) => a.workflows.includes(id)).map((a) => a.name),
        letzterLauf: letzter ? { nr: letzter.nr, status: letzter.status, gestartetAm: letzter.gestartetAm } : null,
      };
    });
  }

  // -------------------------------------------------------------------------------------------
  // Läufe
  // -------------------------------------------------------------------------------------------

  /** Startet einen Lauf und kehrt sofort zurück; er läuft im Hintergrund. */
  starteLauf(workflowId: string, roheEingaben: Record<string, unknown>, angaben: StartAngaben): laeufe.LaufIntern {
    const definition = leseWorkflow(this.ordner, workflowId);
    const start = startVon(definition);
    const { ausloeser } = angaben;
    if (ausloeser === "manuell" && !start.manuell) throw new Fehler(409, `${definition.name} ist nicht für den manuellen Start freigegeben.`);
    if (ausloeser === "agent" && !start.durchAgent) throw new Fehler(409, `${definition.name} darf nicht durch einen Agenten gestartet werden.`);
    if (ausloeser === "zeitplan" && !start.zeitplan) throw new Fehler(409, `${definition.name} hat keinen Zeitplan.`);
    if (ausloeser !== "manuell" && !definition.aktiv) throw new Fehler(409, `${definition.name} ist nicht aktiv.`);

    const aufrufer = angaben.aufruferAufgabeId ? holeAufgabe(this.db, angaben.aufruferAufgabeId) : null;
    const elternLauf = aufrufer?.workflowLauf ?? null;
    if (elternLauf !== null && this.tiefe(elternLauf) >= maxTiefe) throw new Fehler(409, `Workflows dürfen einander höchstens ${maxTiefe} Ebenen tief starten.`);
    const befunde = pruefeWorkflow(definition, this.umgebung()).filter((b) => b.schwere === "fehler");
    if (befunde.length > 0) {
      const name = (id?: string) => (id ? `${knotenMitId(definition, id)?.name ?? id}: ` : "");
      throw new Fehler(409, `${definition.name} ist nicht lauffähig: ${befunde.slice(0, 5).map((b) => `${name(b.knoten)}${b.text}`).join(" · ")}`);
    }
    let eingaben: Record<string, unknown>;
    try {
      eingaben = pruefeStartEingaben(definition, roheEingaben);
    } catch (f) {
      if (f instanceof AufbauFehler) throw new Fehler(400, f.message);
      throw f;
    }

    const chatAufgabeId = this.chatDes(aufrufer);
    const lauf = laeufe.legeLaufAn(this.db, {
      workflowId,
      definition,
      ausloeser,
      eingaben,
      aufruferAufgabeId: aufrufer?.id ?? null,
      chatAufgabeId,
      elternLauf,
      benachrichtigen: angaben.benachrichtigen === true,
      probelauf: angaben.probelauf === true || (elternLauf !== null && laeufe.istProbelauf(this.db, elternLauf)),
    });
    // Direkt aus dem Chat gestartet: Dort erscheint eine Karte mit dem Stand des Laufs.
    if (chatAufgabeId && aufrufer?.id === chatAufgabeId) this.chat.melde(chatAufgabeId, { art: "workflow_lauf", laufNr: lauf.nr, workflowName: definition.name });
    this.lasseLaufen(lauf);
    return lauf;
  }

  /** Wartet, bis der Lauf fertig (oder abgebrochen) ist. */
  async warteAufEnde(nr: number): Promise<laeufe.LaufIntern> {
    const aktiv = this.aktiv.get(nr);
    if (aktiv) return aktiv.ende;
    const lauf = laeufe.holeLauf(this.db, nr);
    if (!lauf) throw new Fehler(404, `Lauf #${nr} gibt es nicht.`);
    return lauf;
  }

  laeuft(nr: number): boolean {
    return this.aktiv.has(nr);
  }

  /**
   * Hält den Lauf an: wartende Freigaben gelten als verworfen, arbeitende Agenten werden abgebrochen.
   * Ein unterbrochener oder fehlgeschlagener Lauf wird damit endgültig beendet (offene Einträge verworfen).
   */
  abbrechen(nr: number, grund = "Von dir abgebrochen."): void {
    const aktiv = this.aktiv.get(nr);
    if (!aktiv) {
      const lauf = laeufe.holeLauf(this.db, nr);
      if (!lauf || (lauf.status !== "unterbrochen" && lauf.status !== "fehlgeschlagen")) throw new Fehler(409, `Lauf #${nr} läuft nicht.`);
      this.verwerfeOffene(nr);
      laeufe.beendeLauf(this.db, nr, "abgebrochen", null, grund);
      this.geaendert();
      this.meldeStatus(nr, lauf.workflowName, "abgebrochen");
      return;
    }
    if (aktiv.abbruch) return;
    aktiv.abbruch = grund;
    this.verwerfeOffene(nr);
    for (const aufgabe of holeAlleAufgaben(this.db)) {
      if (aufgabe.workflowLauf === nr && this.chat.istBeschaeftigt(aufgabe.id)) void this.chat.brecheAb(aufgabe.id);
    }
    // Workflows, die ein Agent in diesem Lauf gestartet hat, enden mit
    for (const unter of this.aktiv.keys()) if (laeufe.holeLauf(this.db, unter)?.elternLauf === nr) this.abbrechen(unter, grund);
    meldeUebersicht({ bereich: "postfach" });
    this.geaendert();
  }

  /**
   * Hält eine Zeile des Protokolls an (V-37): einen Auftrag, ein Element oder einen ganzen Baustein samt
   * allem darunter. Abgebrochen werden die Sitzungen der Agenten; wie es weitergeht, entscheiden
   * Orchestrator, Stapel und Engine (siehe dort).
   */
  brecheSchrittAb(nr: number, schluessel: string): void {
    const aktiv = this.aktiv.get(nr);
    if (!aktiv) throw new Fehler(409, `Lauf #${nr} läuft nicht.`);
    const schritt = laeufe.holeSchritt(this.db, nr, schluessel);
    if (!schritt) throw new Fehler(404, `Diesen Schritt gibt es in Lauf #${nr} nicht.`);
    if (schritt.status !== "laeuft" && schritt.status !== "wartet") throw new Fehler(409, `„${schritt.name}“ läuft nicht mehr.`);
    if (schritt.ebene === 0) aktiv.gestoppt.add(schritt.knotenId);
    // Was darunter arbeitet, zuerst – sonst arbeiten beauftragte Agenten ohne ihren Orchestrator weiter
    const darunter = laeufe
      .holeSchritte(this.db, nr)
      .filter((s) => s.schluessel === schluessel || s.schluessel.startsWith(`${schluessel}[`) || s.schluessel.startsWith(`${schluessel}/`))
      .filter((s) => (s.status === "laeuft" || s.status === "wartet") && s.aufgabeId)
      .sort((a, b) => b.ebene - a.ebene);
    for (const s of darunter) if (this.chat.istBeschaeftigt(s.aufgabeId!)) void this.chat.brecheAb(s.aufgabeId!);
    // Workflows, die ein Agent darin gestartet hat, enden mit
    const aufgabenIds = new Set(darunter.map((s) => s.aufgabeId));
    for (const unter of [...this.aktiv.keys()]) {
      const lauf = laeufe.holeLauf(this.db, unter);
      if (lauf?.aufruferAufgabeId && aufgabenIds.has(lauf.aufruferAufgabeId)) this.abbrechen(unter, "Der Agent, der ihn gestartet hat, wurde abgebrochen.");
    }
    this.geaendert();
  }

  private verwerfeOffene(nr: number): void {
    for (const eintrag of holeEintraegeDesLaufs(this.db, nr)) {
      if (eintrag.art === "meldung" || !offeneStatus.includes(eintrag.status)) continue;
      if (!this.chat.entscheide(eintrag.nr, { art: "verworfen" })) schliesseAb(this.db, eintrag.nr, { status: "verworfen", antwort: "Hinfällig: Der Lauf wurde abgebrochen." });
    }
  }

  /** Nach Unterbrechung oder Fehler: bei den unfertigen Bausteinen weitermachen, Fertiges nicht wiederholen. */
  fortsetzen(nr: number): laeufe.LaufIntern {
    const lauf = laeufe.holeLauf(this.db, nr);
    if (!lauf) throw new Fehler(404, `Lauf #${nr} gibt es nicht.`);
    if (!lauf.definition) throw new Fehler(409, `Lauf #${nr} hat ein altes Format und lässt sich nicht fortsetzen.`);
    if (this.aktiv.has(nr)) throw new Fehler(409, `Lauf #${nr} läuft schon.`);
    if (lauf.status !== "unterbrochen" && lauf.status !== "fehlgeschlagen") {
      throw new Fehler(409, `Lauf #${nr} ist ${lauf.status} – fortsetzen geht nur nach einer Unterbrechung oder einem Fehler.`);
    }
    laeufe.nimmLaufWiederAuf(this.db, nr);
    const wieder = laeufe.holeLauf(this.db, nr)!;
    this.lasseLaufen(wieder);
    return wieder;
  }

  /**
   * Fehlgeschlagene Elemente eines Stapels neu ausführen – in neuen Sitzungen. Fertige Elemente bleiben;
   * alle Bausteine hinter dem Stapel laufen danach neu, weil sich ihre Daten ändern.
   */
  wiederholeFehlgeschlagene(nr: number): laeufe.LaufIntern {
    const lauf = laeufe.holeLauf(this.db, nr);
    if (!lauf) throw new Fehler(404, `Lauf #${nr} gibt es nicht.`);
    if (!lauf.definition) throw new Fehler(409, `Lauf #${nr} hat ein altes Format.`);
    if (this.aktiv.has(nr)) throw new Fehler(409, `Lauf #${nr} läuft noch.`);
    if (lauf.status !== "erfolgreich" && lauf.status !== "fehlgeschlagen") {
      throw new Fehler(409, `Lauf #${nr} ist ${lauf.status} – wiederholen geht nur bei einem fertigen oder fehlgeschlagenen Lauf.`);
    }
    const fehlgeschlagen = laeufe.holeSchritte(this.db, nr).filter((s) => s.typ === "element" && (s.status === "fehler" || s.status === "abgebrochen"));
    if (fehlgeschlagen.length === 0) throw new Fehler(409, `Lauf #${nr} hat keine fehlgeschlagenen Elemente.`);
    const bausteine = new Set(fehlgeschlagen.map((s) => s.knotenId));
    const dahinter = new Set([...bausteine].flatMap((id) => [...nachfolger(lauf.definition!, id)]));
    for (const element of fehlgeschlagen) laeufe.loescheSchritt(this.db, nr, element.schluessel);
    for (const id of bausteine) if (!dahinter.has(id)) laeufe.oeffneSchritt(this.db, nr, id);
    for (const id of dahinter) laeufe.loescheSchritt(this.db, nr, id);
    laeufe.nimmLaufWiederAuf(this.db, nr);
    const wieder = laeufe.holeLauf(this.db, nr)!;
    this.lasseLaufen(wieder);
    return wieder;
  }

  private lasseLaufen(lauf: laeufe.LaufIntern): void {
    const aktiv: AktiverLauf = { abbruch: null, ende: Promise.resolve(lauf), uhr: null, name: lauf.workflowName, gemeldet: lauf.status, gestoppt: new Set() };
    this.aktiv.set(lauf.nr, aktiv);
    const minuten = lauf.definition?.einstellungen.zeitlimitMinuten ?? 0;
    if (minuten > 0) {
      aktiv.uhr = setTimeout(() => this.abbrechen(lauf.nr, `Zeitlimit des Laufs (${minuten} min) erreicht.`), minuten * 60_000);
      aktiv.uhr.unref();
    }
    aktiv.ende = new Motor(lauf, this)
      .fuehreAus()
      .then((ende) => {
        laeufe.beendeLauf(this.db, lauf.nr, ende.status, ende.ergebnis, ende.fehler);
        return laeufe.holeLauf(this.db, lauf.nr)!;
      })
      .finally(() => {
        if (aktiv.uhr) clearTimeout(aktiv.uhr);
        this.aktiv.delete(lauf.nr);
      })
      .then((fertig) => {
        this.geaendert();
        if (aktiv.gemeldet !== fertig.status) this.meldeStatus(fertig.nr, fertig.workflowName, fertig.status);
        this.benachrichtige(fertig);
        return fertig;
      });
    // Die Engine fängt ihre Fehler selbst; scheitert trotzdem etwas (z. B. die Datenbank), soll das
    // nicht als unbehandelter Fehler die ganze App beenden.
    aktiv.ende.catch((fehler) => console.error(`Workflow-Lauf #${lauf.nr}:`, fehler));
    this.geaendert();
    this.meldeStatus(lauf.nr, lauf.workflowName, lauf.status);
  }

  /** Hat der Agent nicht gewartet, erfährt er im Chat, dass der Lauf fertig ist (E-71). */
  private benachrichtige(lauf: laeufe.LaufIntern): void {
    if (!lauf.benachrichtigen || !lauf.aufruferAufgabeId || !holeAufgabe(this.db, lauf.aufruferAufgabeId)) return;
    this.chat.setzeFortAusPostfach(lauf.aufruferAufgabeId, `[Hinweis der App: ${beschreibeLauf(lauf)}]`);
  }

  private tiefe(nr: number): number {
    let tiefe = 1;
    for (let eltern = laeufe.holeLauf(this.db, nr)?.elternLauf ?? null; eltern !== null; tiefe++) eltern = laeufe.holeLauf(this.db, eltern)?.elternLauf ?? null;
    return tiefe;
  }

  /** Der Chat, in dem Freigaben des Laufs erscheinen: der aufrufende Chat bzw. der Chat des aufrufenden Laufs. */
  private chatDes(aufrufer: AufgabeIntern | null): string | null {
    if (!aufrufer) return null;
    if (aufrufer.herkunft === "chat") return aufrufer.id;
    if (aufrufer.herkunft === "auftrag") return aufrufer.elternAufgabe;
    return aufrufer.workflowLauf ? laeufe.chatDesLaufs(this.db, aufrufer.workflowLauf) : null;
  }

  // -------------------------------------------------------------------------------------------
  // Für die Engine (AblaufUmgebung)
  // -------------------------------------------------------------------------------------------

  warteAufEntscheidung(aufgabeId: string, nr: number): Promise<NutzerEntscheidung> {
    return this.chat.warteAufEntscheidung(aufgabeId, nr);
  }

  bereiteAufgabeVor(aufgabeId: string, vorbereitung: AufgabenVorbereitung): void {
    this.aufgaben.set(aufgabeId, vorbereitung);
  }

  async raeumeAufgabeAuf(aufgabeId: string): Promise<void> {
    this.aufgaben.delete(aufgabeId);
    await this.chat.gibSitzungFrei(aufgabeId);
  }

  abbruchGrund(laufNr: number): string | null {
    return this.aktiv.get(laufNr)?.abbruch ?? null;
  }

  istGestoppt(laufNr: number, knotenId: string): boolean {
    return this.aktiv.get(laufNr)?.gestoppt.has(knotenId) ?? false;
  }

  geaendert(): void {
    meldeUebersicht({ bereich: "workflows" });
    // Wartet ein Lauf jetzt auf David (oder nicht mehr)? Gemeldet wird nur der Wechsel.
    for (const [nr, aktiv] of this.aktiv) {
      const status = laeufe.laufStatus(this.db, nr);
      if (!status || status === aktiv.gemeldet) continue;
      aktiv.gemeldet = status;
      this.meldeStatus(nr, aktiv.name, status);
    }
  }

  /** Live an alle Fenster: Daraus werden Benachrichtigungen und der Zähler in der Navigation. */
  private meldeStatus(nr: number, workflowName: string, status: LaufStatus): void {
    meldeUebersicht({ bereich: "lauf_status", nr, workflowName, status });
  }

  // -------------------------------------------------------------------------------------------
  // Für den Chat-Dienst (ChatErgaenzung)
  // -------------------------------------------------------------------------------------------

  /** Zusätzliche Tools einer Sitzung: die des Bausteins (ergebnis_melden, agent_beauftragen) und Workflows für zugeordnete Agenten. */
  zusatzWerkzeuge(aufgabe: AufgabeIntern): PlattformTool[] {
    const vorbereitung = this.aufgaben.get(aufgabe.id);
    const werkzeuge = [...(vorbereitung?.werkzeuge ?? [])];
    const agent = holeAgent(aufgabe.agentId);
    const erlaubt = listeWorkflows(this.ordner).filter((w) => w.definition && startVon(w.definition).durchAgent && w.definition.aktiv && agent?.workflows.includes(w.id));
    if (erlaubt.length > 0) werkzeuge.push(...workflowWerkzeuge(this, aufgabe, erlaubt.map((w) => ({ id: w.id, definition: w.definition! }))));
    return werkzeuge;
  }

  sitzungsVorgaben(aufgabe: AufgabeIntern): SitzungsVorgaben | null {
    return this.aufgaben.get(aufgabe.id)?.vorgaben ?? null;
  }

  /** Wartet eine Aufgabe des Laufs auf David (Freigabe, Rückfrage), zeigen ihre Zeile und der Lauf „wartet“. */
  statusGeaendert(aufgabeId: string, status: AufgabenStatus): void {
    const vorbereitung = this.aufgaben.get(aufgabeId);
    if (!vorbereitung || !this.aktiv.has(vorbereitung.lauf)) return;
    if (status !== "wartet" && status !== "arbeitet") return;
    laeufe.vermerkeImSchritt(this.db, vorbereitung.lauf, vorbereitung.schluessel, { status: status === "wartet" ? "wartet" : "laeuft" });
    laeufe.aktualisiereWartestatus(this.db, vorbereitung.lauf);
    this.geaendert();
  }

  /** Nach jedem Modellaufruf einer Aufgabe des Laufs: Ist das Credit-Limit überschritten (E-69)? */
  verbrauchGemeldet(aufgabeId: string): void {
    const laufNr = holeAufgabe(this.db, aufgabeId)?.workflowLauf;
    if (!laufNr || !this.aktiv.has(laufNr)) return;
    const lauf = laeufe.holeLauf(this.db, laufNr)!;
    const verbraucht = credits(summeDesWorkflowLaufs(this.db, laufNr));
    if (verbraucht > lauf.creditLimit) {
      this.abbrechen(laufNr, `Credit-Limit erreicht: ${verbraucht.toFixed(2)} von ${lauf.creditLimit} AI-Credits verbraucht.`);
    }
  }

  // -------------------------------------------------------------------------------------------
  // Für die Zeitsteuerung
  // -------------------------------------------------------------------------------------------

  zeitplanQuelle(): ZeitsteuerungsQuelle {
    return {
      geplante: () =>
        listeWorkflows(this.ordner).flatMap((w) => {
          const plan = w.definition?.aktiv ? startVon(w.definition).zeitplan : null;
          return plan ? [{ id: w.id, zeitplan: plan }] : [];
        }),
      laeuftNoch: (id) =>
        [...this.aktiv.keys()].some((nr) => {
          const lauf = laeufe.holeLauf(this.db, nr);
          return lauf?.workflowId === id && lauf.ausloeser === "zeitplan";
        }),
      starte: (id) => void this.starteLauf(id, {}, { ausloeser: "zeitplan" }),
      protokolliere: (text) => console.log(text),
    };
  }
}

/** Kurzer Text zum Stand eines Laufs – für den Agenten (Tool-Ergebnis, Nachricht im Chat). */
export function beschreibeLauf(lauf: laeufe.LaufIntern): string {
  const kopf = `Lauf #${lauf.nr} von Workflow „${lauf.workflowName}“`;
  const abschnitte = Array.isArray(lauf.ergebnis) ? (lauf.ergebnis as ErgebnisAbschnitt[]) : [];
  const ergebnis = abschnitte.length > 0 ? `\nErgebnis:\n${ergebnisAlsText(abschnitte)}` : "";
  switch (lauf.status) {
    case "laeuft":
      return `${kopf} läuft gerade${lauf.aktuellerSchritt ? ` – Baustein: ${lauf.aktuellerSchritt}` : ""}.`;
    case "wartet":
      return `${kopf} wartet auf eine Entscheidung des Nutzers${lauf.aktuellerSchritt ? ` – Baustein: ${lauf.aktuellerSchritt}` : ""}.`;
    case "erfolgreich":
      return `${kopf} ist erfolgreich fertig.${ergebnis}`;
    case "fehlgeschlagen":
      return `${kopf} ist fehlgeschlagen: ${lauf.fehler ?? "ohne Angabe"}`;
    case "abgebrochen":
      return `${kopf} wurde abgebrochen: ${lauf.fehler ?? "ohne Angabe"}`;
    case "unterbrochen":
      return `${kopf} ist unterbrochen (App beendet). Der Nutzer kann ihn fortsetzen.`;
  }
}
