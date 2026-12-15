// Geplante Aufgaben (seit 2026-12-13): Ein Agent führt einen Prompt nach Zeitplan aus – für kleine,
// wiederkehrende Arbeiten ohne Workflow.
//
// - Jede Ausführung ist ein eigener Chat (Aufgabe mit Herkunft "geplant"). Er steht nicht in der Chat-Liste,
//   nur auf der Seite „Geplante Aufgaben“; dort lässt er sich öffnen und weiterschreiben.
// - David ist nicht dabei: Freigaben und Rückfragen warten im Postfach. Lehnt er ab, reagiert der Agent
//   selbst darauf (wie im Workflow) und liefert sein Ergebnis mit dem, was er hat.
// - Zeitplan nur, solange die App läuft; Verpasstes wird nicht nachgeholt (wie bei Workflows, E-70). Läuft
//   oder wartet der letzte Lauf noch, entfällt der Start – das steht dann als Hinweis an der Aufgabe.
// - Einmalige Aufgaben sind nach ihrem Lauf pausiert.
// - Mit dem Prompt geht ein Hinweis an den Agenten, dass niemand zusieht – sichtbar im Lauf (E-114).
// - Einzelne Tools des Agenten lassen sich je Aufgabe wegnehmen (z. B. Mails nur lesen): Das Tool-Gateway
//   behandelt sie im Lauf wie „verbieten“, der Agent bekommt sie gar nicht erst angeboten.
// - Beendete Läufe sind „neu“, bis David die Aufgabe ansieht – die Seite zeigt sie als Zähler.
import type { FertigerLauf, GeplantAusloeser, GeplanteAufgabe, GeplanteAufgabeDaten, GeplanterLauf, GeplanterZeitplan } from "../../gemeinsam/geplant.ts";
import { geplantHinweis } from "../../gemeinsam/geplant.ts";
import type { AufgabenStatus, ModellWahl } from "../../gemeinsam/typen.ts";
import { AufbauFehler, normalisiereZeitplan } from "../../gemeinsam/workflow/pruefen.ts";
import type { ChatDienst, ChatErgaenzung, VorNachricht } from "../chat/chat-dienst.ts";
import { meldeUebersicht } from "../chat/live-verteiler.ts";
import { holeAgent } from "../agenten/agenten-ordner.ts";
import { holeAufgabe, legeGeplantenLaufAn, setzeProjekt, type AufgabeIntern } from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import * as geplante from "../datenbank/geplante-aufgaben.ts";
import { zaehleOffeneDesLaufs } from "../datenbank/postfach.ts";
import { holeProjekt } from "../datenbank/projekte.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";
import { summeDerAufgabe } from "../datenbank/verbrauch.ts";
import { Fehler } from "../fehler.ts";
import { sprachAgentId } from "../sprache/sprach-agent.ts";
import { nurDirekt } from "../../gemeinsam/einrichter.ts";
import { Zeitsteuerung, type ZeitsteuerungsQuelle } from "../zeitsteuerung/zeitsteuerung.ts";
import { werteLaufAus } from "./lauf-auswertung.ts";

/** So viele Läufe zeigt der Feed, wenn nichts anderes verlangt ist */
export const standardAnzahlLaeufe = 30;

export class GeplantDienst implements ChatErgaenzung {
  private db: Datenbank;
  private chat: ChatDienst;
  private zeitsteuerung: Zeitsteuerung;
  /** Läufe, deren nächste Nachricht der geplante Prompt ist: Sie bekommen den Hinweis mit (Name der Aufgabe) */
  private ersteNachricht = new Map<string, string>();
  /** Letzter Status je Lauf – Benachrichtigungen nur bei echten Wechseln, nicht z. B. beim Start der App */
  private letzterStatus = new Map<string, AufgabenStatus>();

  constructor(db: Datenbank, chat: ChatDienst) {
    this.db = db;
    this.chat = chat;
    chat.ergaenze(this);
    this.zeitsteuerung = new Zeitsteuerung(this.zeitplanQuelle());
  }

  starteZeitsteuerung(): void {
    this.zeitsteuerung.starte();
  }

  beende(): void {
    this.zeitsteuerung.beende();
  }

  /** Für Tests: einen Takt mit vorgegebener Uhrzeit */
  pruefeZeitplan(jetzt: Date): void {
    this.zeitsteuerung.pruefe(jetzt);
  }

  alle(): GeplanteAufgabe[] {
    return geplante.holeAlleGeplanten(this.db).map((g) => this.ansicht(g));
  }

  hole(id: string): GeplanteAufgabe {
    return this.ansicht(this.gespeichert(id));
  }

  async legeAn(roh: unknown): Promise<GeplanteAufgabe> {
    const daten = await this.pruefeEingabe(roh);
    const neu = geplante.legeGeplanteAn(this.db, daten);
    meldeUebersicht({ bereich: "geplant" });
    return this.hole(neu.id);
  }

  async aendere(id: string, roh: unknown): Promise<GeplanteAufgabe> {
    this.gespeichert(id);
    geplante.aendereGeplante(this.db, id, await this.pruefeEingabe(roh));
    meldeUebersicht({ bereich: "geplant", id });
    return this.hole(id);
  }

  /** Pausieren oder wieder aktivieren, ohne das Formular */
  setzeAktiv(id: string, aktiv: boolean): GeplanteAufgabe {
    const g = this.gespeichert(id);
    if (aktiv && g.zeitplan.art === "einmalig" && new Date(g.zeitplan.zeitpunkt) <= new Date()) {
      throw new Fehler(400, "Der Zeitpunkt liegt in der Vergangenheit. Bitte unter „Bearbeiten“ einen neuen wählen.");
    }
    geplante.setzeAktiv(this.db, id, aktiv);
    meldeUebersicht({ bereich: "geplant", id });
    return this.hole(id);
  }

  /** Löscht die Aufgabe mit allen Läufen (Verlauf, Postfach-Einträge, Arbeitsordner). */
  async loesche(id: string): Promise<void> {
    this.gespeichert(id);
    const laeufe = geplante.holeLaeufe(this.db, id);
    if (laeufe.some((l) => this.arbeitet(l.aufgabeId))) throw new Fehler(409, "Ein Lauf arbeitet gerade. Bitte erst abbrechen.");
    for (const lauf of laeufe) await this.chat.loescheAufgabe(lauf.aufgabeId);
    geplante.loescheGeplante(this.db, id);
    meldeUebersicht({ bereich: "geplant" });
    meldeUebersicht({ bereich: "postfach" });
  }

  /** Die Läufe für den Feed, neueste zuerst */
  laeufe(id: string, anzahl = standardAnzahlLaeufe): GeplanterLauf[] {
    this.gespeichert(id);
    return geplante.holeLaeufe(this.db, id, anzahl).map((lauf) => {
      const aufgabe = holeAufgabe(this.db, lauf.aufgabeId)!;
      return {
        aufgabeId: lauf.aufgabeId,
        gestartetAm: lauf.gestartetAm,
        ausloeser: lauf.ausloeser,
        ...werteLaufAus(holeEreignisse(this.db, lauf.aufgabeId), aufgabe.status),
        offenImPostfach: zaehleOffeneDesLaufs(this.db, lauf.aufgabeId),
        neu: !lauf.gesehen && aufgabe.status !== "arbeitet" && aufgabe.status !== "eingereiht" && aufgabe.status !== "wartet",
        verbrauch: summeDerAufgabe(this.db, lauf.aufgabeId),
      };
    });
  }

  /** David hat die Läufe der Aufgabe angesehen: Die beendeten zählen nicht mehr als neu. */
  markiereGesehen(id: string): void {
    this.gespeichert(id);
    if (geplante.markiereGesehen(this.db, id) > 0) meldeUebersicht({ bereich: "geplant", id });
  }

  /** „Fertig“ im Postfach: beendete Läufe aller Aufgaben, neueste zuerst */
  fertigeLaeufe(anzahl = 50): FertigerLauf[] {
    return geplante.holeBeendeteLaeufe(this.db, anzahl).map((lauf) => {
      const aufgabe = holeAufgabe(this.db, lauf.aufgabeId)!;
      const ereignisse = holeEreignisse(this.db, lauf.aufgabeId);
      const { stand, ergebnis, meldung } = werteLaufAus(ereignisse, aufgabe.status);
      const agent = ereignisse.find((e) => e.art === "agent");
      return {
        aufgabeId: lauf.aufgabeId,
        geplantId: lauf.geplantId,
        name: lauf.name,
        agent: agent?.art === "agent" ? agent.name : (holeAgent(aufgabe.agentId)?.name ?? null),
        gestartetAm: lauf.gestartetAm,
        // Beendet heißt: weder läuft er noch wartet er
        stand: stand as FertigerLauf["stand"],
        ergebnis,
        meldung,
        neu: !lauf.gesehen,
      };
    });
  }

  /** Einen Lauf als gesehen vermerken – oder alle beendeten, ohne `aufgabeId` („Alle gelesen“ im Postfach) */
  markiereLaufGesehen(aufgabeId?: string): void {
    if (geplante.markiereLaufGesehen(this.db, aufgabeId) > 0) meldeUebersicht({ bereich: "geplant" });
  }

  /** Für den Zähler in der Navigation: beendete Läufe aller Aufgaben, die David noch nicht gesehen hat */
  anzahlNeue(): number {
    return geplante.zaehleNeue(this.db);
  }

  async loescheLauf(aufgabeId: string): Promise<void> {
    const lauf = geplante.holeLauf(this.db, aufgabeId);
    if (!lauf) throw new Fehler(404, "Den Lauf gibt es nicht.");
    await this.chat.loescheAufgabe(aufgabeId);
    geplante.loescheLaufZeile(this.db, aufgabeId);
    this.letzterStatus.delete(aufgabeId);
    meldeUebersicht({ bereich: "geplant", id: lauf.geplantId });
  }

  /**
   * Startet einen Lauf: neuer Chat mit Agent, Modell und Projekt der Aufgabe, der Prompt als erste Nachricht.
   * Liefert die Aufgabe des Laufs. Läuft der letzte noch oder wartet er, gibt es keinen zweiten.
   */
  fuehreAus(id: string, ausloeser: GeplantAusloeser): string {
    const g = this.gespeichert(id);
    if (geplante.hatOffenenLauf(this.db, id)) {
      throw new Fehler(409, "Der letzte Lauf arbeitet noch oder wartet auf eine Freigabe im Postfach.");
    }
    if (!holeAgent(g.agentId)) throw new Fehler(409, `Den Agenten „${g.agentId}“ gibt es nicht mehr. Bitte die Aufgabe bearbeiten.`);

    const zeit = new Date().toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    const lauf = legeGeplantenLaufAn(this.db, `${g.name} · ${zeit}`, g.agentId, g.modellWahl);
    geplante.vermerkeLauf(this.db, lauf.id, id, ausloeser);
    // Ein gelöschtes Projekt: ohne Projekt weiter, und David erfährt es an der Aufgabe
    const projekt = g.projektId ? holeProjekt(this.db, g.projektId) : null;
    if (projekt) setzeProjekt(this.db, lauf.id, projekt.id);
    geplante.setzeHinweis(this.db, id, g.projektId && !projekt ? "Das Projekt gibt es nicht mehr – der letzte Lauf arbeitete ohne Projekt." : "");
    if (ausloeser === "zeitplan" && g.zeitplan.art === "einmalig") geplante.setzeAktiv(this.db, id, false);

    this.ersteNachricht.set(lauf.id, g.name);
    this.chat.nimmNachrichtAn(lauf.id, g.prompt);
    meldeUebersicht({ bereich: "geplant", id });
    return lauf.id;
  }

  // -------------------------------------------------------------------------------------------
  // Ergänzung des Chat-Dienstes
  // -------------------------------------------------------------------------------------------

  zusatzWerkzeuge(): PlattformTool[] {
    return [];
  }

  /** Im Lauf einer geplanten Aufgabe fehlen die Tools, die ihr weggenommen sind (gelesen bei jedem Aufruf) */
  gesperrteTools(aufgabeId: string): string[] {
    const lauf = geplante.holeLauf(this.db, aufgabeId);
    return lauf ? (geplante.holeGeplante(this.db, lauf.geplantId)?.gesperrteTools ?? []) : [];
  }

  /** Mit dem geplanten Prompt geht der Hinweis mit, dass niemand zusieht – im Lauf sichtbar unter der Nachricht */
  vorNachricht(aufgabe: AufgabeIntern): VorNachricht | null {
    const name = this.ersteNachricht.get(aufgabe.id);
    if (name === undefined) return null;
    this.ersteNachricht.delete(aufgabe.id);
    return { hinweis: geplantHinweis(name) };
  }

  /** Seite aktuell halten und bei „wartet“, „fertig“, „fehlgeschlagen“, „abgebrochen“ benachrichtigen */
  statusGeaendert(aufgabeId: string, status: AufgabenStatus): void {
    const lauf = geplante.holeLauf(this.db, aufgabeId);
    if (!lauf) return;
    meldeUebersicht({ bereich: "geplant", id: lauf.geplantId });

    const vorher = this.letzterStatus.get(aufgabeId);
    this.letzterStatus.set(aufgabeId, status);
    const warNochDran = vorher === "arbeitet" || vorher === "wartet" || vorher === "eingereiht";
    let stand: "wartet" | "fertig" | "fehler" | "abgebrochen" | null = null;
    if (status === "wartet" && vorher !== "wartet") stand = "wartet";
    else if (status !== "arbeitet" && status !== "wartet" && status !== "eingereiht" && warNochDran) {
      const ausgewertet = werteLaufAus(holeEreignisse(this.db, aufgabeId), status).stand;
      stand = ausgewertet === "laeuft" || ausgewertet === "wartet" ? null : ausgewertet;
      this.letzterStatus.delete(aufgabeId);
    }
    if (!stand) return;
    const name = geplante.holeGeplante(this.db, lauf.geplantId)?.name ?? holeAufgabe(this.db, aufgabeId)?.titel ?? "Geplante Aufgabe";
    meldeUebersicht({ bereich: "geplant_status", geplantId: lauf.geplantId, aufgabeId, name, stand });
  }

  // -------------------------------------------------------------------------------------------
  // Intern
  // -------------------------------------------------------------------------------------------

  private zeitplanQuelle(): ZeitsteuerungsQuelle {
    return {
      geplante: () => geplante.holeAlleGeplanten(this.db).flatMap((g) => (g.aktiv ? [{ id: g.id, zeitplan: g.zeitplan }] : [])),
      laeuftNoch: (id) => geplante.hatOffenenLauf(this.db, id),
      starte: (id) => void this.fuehreAus(id, "zeitplan"),
      protokolliere: (text) => console.log(text),
      ausgelassen: (id, grund) => {
        const zeit = new Date().toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
        geplante.setzeHinweis(this.db, id, `${zeit} ausgelassen: ${grund}`);
        meldeUebersicht({ bereich: "geplant", id });
      },
    };
  }

  private arbeitet(aufgabeId: string): boolean {
    const status = holeAufgabe(this.db, aufgabeId)?.status;
    return status === "arbeitet" || status === "eingereiht";
  }

  private gespeichert(id: string): geplante.GeplantGespeichert {
    const g = geplante.holeGeplante(this.db, id);
    if (!g) throw new Fehler(404, "Die geplante Aufgabe gibt es nicht.");
    return g;
  }

  private ansicht(g: geplante.GeplantGespeichert): GeplanteAufgabe {
    const [letzter] = geplante.holeLaeufe(this.db, g.id, 1);
    const status = letzter ? holeAufgabe(this.db, letzter.aufgabeId)?.status : undefined;
    const naechste = g.aktiv ? this.zeitsteuerung.naechste(g.id, g.zeitplan) : null;
    return {
      ...g,
      naechsteAusfuehrung: naechste?.toISOString() ?? null,
      letzterLauf:
        letzter && status ? { gestartetAm: letzter.gestartetAm, stand: werteLaufAus(holeEreignisse(this.db, letzter.aufgabeId), status).stand } : null,
      anzahlLaeufe: geplante.zaehleLaeufe(this.db, g.id),
      neueAusgaben: geplante.zaehleNeue(this.db, g.id),
    };
  }

  /** Prüft, was aus dem Browser (oder vom Einrichter) kommt, und macht daraus gültige Daten. Wirft Fehler 400 mit lesbarer Meldung. */
  async pruefeEingabe(roh: unknown): Promise<GeplanteAufgabeDaten> {
    const r = (roh ?? {}) as Record<string, any>;
    const name = String(r.name ?? "").trim();
    const prompt = String(r.prompt ?? "").trim();
    const agentId = String(r.agentId ?? "");
    if (!name) throw new Fehler(400, "Bitte einen Namen angeben.");
    if (name.length > 80) throw new Fehler(400, "Der Name ist zu lang (höchstens 80 Zeichen).");
    if (!prompt) throw new Fehler(400, "Bitte den Prompt angeben – was der Agent tun soll.");
    // Der Sprachassistent redet nur und hat keine Tools – für Aufgaben ohne Gespräch taugt er nicht
    if (!holeAgent(agentId) || agentId === sprachAgentId) throw new Fehler(400, "Bitte einen Agenten wählen.");
    // Den Einrichter spricht nur David selbst an, nie ein Zeitplan (E-174)
    if (nurDirekt(agentId)) throw new Fehler(400, "Der Einrichter arbeitet nur im Chat mit dir, nicht nach Zeitplan.");

    const modellWahl: ModellWahl = {
      modell: String(r.modellWahl?.modell ?? ""),
      denkaufwand: String(r.modellWahl?.denkaufwand ?? ""),
      kontext: r.modellWahl?.kontext === "lang" ? "lang" : "standard",
    };
    await this.chat.pruefeModellWahl(modellWahl);

    const projektId = r.projektId ? String(r.projektId) : null;
    if (projektId && !holeProjekt(this.db, projektId)) throw new Fehler(400, "Das Projekt gibt es nicht.");

    const zeitplan = pruefeZeitplan(r.zeitplan);
    const aktiv = r.aktiv !== false;
    if (aktiv && zeitplan.art === "einmalig" && new Date(zeitplan.zeitpunkt) <= new Date()) {
      throw new Fehler(400, "Der Zeitpunkt liegt in der Vergangenheit.");
    }
    return { name, prompt, agentId, modellWahl, projektId, zeitplan, gesperrteTools: pruefeGesperrte(r.gesperrteTools), aktiv };
  }
}

/** "server/tool", ohne Doppelte. Unbekannte Tools bleiben stehen – die Tool-Liste eines Servers kann gerade fehlen. */
function pruefeGesperrte(roh: unknown): string[] {
  if (roh === undefined || roh === null) return [];
  if (!Array.isArray(roh) || roh.some((t) => typeof t !== "string" || !/^[^/\s]+\/[^/\s]+$/.test(t))) {
    throw new Fehler(400, "Gesperrte Tools: eine Liste wie „outlook/mail_senden“ erwartet.");
  }
  return [...new Set(roh as string[])].sort();
}

function pruefeZeitplan(roh: any): GeplanterZeitplan {
  if (roh?.art === "einmalig") {
    const zeitpunkt = String(roh.zeitpunkt ?? "");
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(zeitpunkt) || Number.isNaN(new Date(zeitpunkt).getTime())) {
      throw new Fehler(400, "Zeitplan: Datum und Uhrzeit angeben.");
    }
    return { art: "einmalig", zeitpunkt };
  }
  try {
    const plan = normalisiereZeitplan(roh);
    if (!plan) throw new Fehler(400, "Bitte einen Zeitplan angeben.");
    return plan;
  } catch (fehler) {
    if (fehler instanceof AufbauFehler) throw new Fehler(400, fehler.message);
    throw fehler;
  }
}
