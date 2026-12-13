// Startet Workflows und geplante Aufgaben nach ihrem Zeitplan. Läuft nur, solange die App läuft (E-07).
// Verpasste Zeitpunkte werden verworfen, nicht nachgeholt (E-70): War der Rechner aus oder im
// Ruhezustand, startet es erst zum nächsten regulären Zeitpunkt – das spart Credits. Eine einmalige
// Ausführung, deren Zeitpunkt verpasst wurde, entfällt ganz.
// Jede Art (Workflows, geplante Aufgaben) hat ihre eigene Zeitsteuerung mit eigener Quelle.
import type { GeplanterZeitplan } from "../../gemeinsam/geplant.ts";
import type { Zeitplan } from "../../gemeinsam/workflow/typen.ts";

/** Workflows kennen nur Uhrzeit und Intervall, geplante Aufgaben auch einmalig */
export type Plan = Zeitplan | GeplanterZeitplan;

/** So oft wird nachgesehen */
const takt = 30_000;
/** Liegt ein Zeitpunkt länger zurück (Ruhezustand), gilt er als verpasst */
export const toleranz = 5 * 60_000;

/** Liegt der Zeitpunkt zwischen der letzten Prüfung (ausschließlich) und jetzt (einschließlich) – und höchstens `toleranz` zurück? */
function imFenster(zeitpunkt: Date, letztePruefung: Date, jetzt: Date): boolean {
  return zeitpunkt > letztePruefung && zeitpunkt <= jetzt && jetzt.getTime() - zeitpunkt.getTime() <= toleranz;
}

/** Uhrzeit-Plan: Ist ein geplanter Zeitpunkt seit der letzten Prüfung dran? */
export function uhrzeitFaellig(plan: Extract<Zeitplan, { art: "uhrzeit" }>, letztePruefung: Date, jetzt: Date): boolean {
  // Der Zeitpunkt kann am Tag der letzten Prüfung oder heute liegen (Prüfung kurz vor Mitternacht)
  for (const tag of [letztePruefung, jetzt]) {
    const zeitpunkt = uhrzeitAm(tag, plan.uhrzeit);
    if (imFenster(zeitpunkt, letztePruefung, jetzt) && plan.wochentage.includes(zeitpunkt.getDay())) return true;
  }
  return false;
}

/** Einmalig: Ist der Zeitpunkt seit der letzten Prüfung dran? (Ortszeit, wie im Formular eingegeben) */
export function einmaligFaellig(plan: { zeitpunkt: string }, letztePruefung: Date, jetzt: Date): boolean {
  const zeitpunkt = new Date(plan.zeitpunkt);
  return !Number.isNaN(zeitpunkt.getTime()) && imFenster(zeitpunkt, letztePruefung, jetzt);
}

function uhrzeitAm(tag: Date, uhrzeit: string): Date {
  const [stunde, minute] = uhrzeit.split(":").map(Number);
  const zeitpunkt = new Date(tag);
  zeitpunkt.setHours(stunde, minute, 0, 0);
  return zeitpunkt;
}

/** Nächster Zeitpunkt eines Uhrzeit-Plans nach `jetzt` – für die Anzeige. Null ohne Wochentage. */
export function naechsteUhrzeit(plan: Extract<Zeitplan, { art: "uhrzeit" }>, jetzt: Date): Date | null {
  for (let tage = 0; tage <= 7; tage++) {
    const tag = new Date(jetzt);
    tag.setDate(tag.getDate() + tage);
    const zeitpunkt = uhrzeitAm(tag, plan.uhrzeit);
    if (zeitpunkt > jetzt && plan.wochentage.includes(zeitpunkt.getDay())) return zeitpunkt;
  }
  return null;
}

export interface ZeitsteuerungsQuelle {
  /** Was einen Zeitplan hat und aktiv ist */
  geplante(): { id: string; zeitplan: Plan }[];
  /** Läuft davon noch ein Lauf vom letzten Mal? Dann wird nicht noch einer gestartet. */
  laeuftNoch(id: string): boolean;
  starte(id: string): void;
  /** Für Meldungen in der Konsole (z. B. Start abgelehnt) */
  protokolliere(text: string): void;
  /** Ein fälliger Start fand nicht statt – z. B. um es David auf der Seite zu zeigen */
  ausgelassen?(id: string, grund: string): void;
}

export class Zeitsteuerung {
  private quelle: ZeitsteuerungsQuelle;
  private letztePruefung: Date;
  /** Je Eintrag mit Intervall: wann er das nächste Mal dran ist, und zu welchem Abstand das gerechnet ist */
  private naechsterIntervall = new Map<string, { zeit: number; minuten: number }>();
  private uhr: NodeJS.Timeout | null = null;

  constructor(quelle: ZeitsteuerungsQuelle, jetzt = new Date()) {
    this.quelle = quelle;
    // Alles vor dem Start der App ist verpasst.
    this.letztePruefung = jetzt;
  }

  starte(): void {
    this.uhr = setInterval(() => this.pruefe(), takt);
    this.uhr.unref();
  }

  beende(): void {
    if (this.uhr) clearInterval(this.uhr);
  }

  /** Ein Takt. Öffentlich, damit Tests eine Uhrzeit vorgeben können. */
  pruefe(jetzt = new Date()): void {
    const geplant = this.quelle.geplante();
    for (const { id, zeitplan } of geplant) {
      if (this.istFaellig(id, zeitplan, jetzt)) this.starteWennFrei(id);
    }
    // Gelöschte oder umgestellte Einträge vergessen
    for (const id of this.naechsterIntervall.keys()) {
      if (!geplant.some((g) => g.id === id && g.zeitplan.art === "intervall")) this.naechsterIntervall.delete(id);
    }
    this.letztePruefung = jetzt;
  }

  /** Wann es das nächste Mal startet – für die Anzeige. Null, wenn nichts mehr ansteht (einmalig vorbei). */
  naechste(id: string, plan: Plan, jetzt = new Date()): Date | null {
    if (plan.art === "uhrzeit") return naechsteUhrzeit(plan, jetzt);
    if (plan.art === "einmalig") {
      const zeitpunkt = new Date(plan.zeitpunkt);
      return zeitpunkt > jetzt ? zeitpunkt : null;
    }
    return new Date(this.intervall(id, plan.minuten, jetzt).zeit);
  }

  /**
   * Der nächste Zeitpunkt eines Intervalls. Neu (App gestartet, gerade eingetragen oder Abstand geändert):
   * das erste Mal nach einem vollen Intervall ab jetzt.
   */
  private intervall(id: string, minuten: number, jetzt: Date): { zeit: number; minuten: number } {
    const bisher = this.naechsterIntervall.get(id);
    if (bisher && bisher.minuten === minuten) return bisher;
    const neu = { zeit: jetzt.getTime() + minuten * 60_000, minuten };
    this.naechsterIntervall.set(id, neu);
    return neu;
  }

  private istFaellig(id: string, zeitplan: Plan, jetzt: Date): boolean {
    if (zeitplan.art === "uhrzeit") return uhrzeitFaellig(zeitplan, this.letztePruefung, jetzt);
    if (zeitplan.art === "einmalig") return einmaligFaellig(zeitplan, this.letztePruefung, jetzt);

    const naechster = this.intervall(id, zeitplan.minuten, jetzt);
    if (jetzt.getTime() < naechster.zeit) return false;
    this.naechsterIntervall.set(id, { zeit: jetzt.getTime() + zeitplan.minuten * 60_000, minuten: zeitplan.minuten });
    return jetzt.getTime() - naechster.zeit <= toleranz;
  }

  private starteWennFrei(id: string): void {
    if (this.quelle.laeuftNoch(id)) {
      this.quelle.protokolliere(`Zeitplan: ${id} läuft noch vom letzten Mal, dieser Start entfällt.`);
      this.quelle.ausgelassen?.(id, "Der letzte Lauf lief noch oder wartete auf dich.");
      return;
    }
    try {
      this.quelle.starte(id);
    } catch (fehler) {
      this.quelle.protokolliere(`Zeitplan: ${id} ließ sich nicht starten: ${(fehler as Error).message}`);
      this.quelle.ausgelassen?.(id, (fehler as Error).message);
    }
  }
}
