// Der ADT-MCP holt Konfiguration und SSO-Cookie bei der App. Er läuft als eigener Prozess (Copilot
// startet ihn je Sitzung), die Anmeldung aber gibt es nur einmal: Die App öffnet Edge, hält das
// Cookie im Speicher und gibt es den ADT-MCP-Prozessen auf Anfrage. So geht Edge nicht für jeden
// Chat neu auf, und ein Passwort gibt es nirgends (nur SSO, E-63).
//
// Wo die App erreichbar ist, steht in der Zugangsdatei, die die App bei jedem Start schreibt; ihr
// Pfad kommt als Argument: --zugang <pfad>.
import fs from "node:fs";
import type { AdtLaufzeitKonfiguration } from "../../gemeinsam/typen.ts";

interface Zugang {
  adresse: string;
  schluessel: string;
}

/** Name des Kopfes, der den Schlüssel trägt – die App prüft ihn bei jeder internen Anfrage. */
export const schluesselKopf = "x-harness-schluessel";

export class AppZugang {
  private datei: string;

  constructor(datei: string) {
    this.datei = datei;
  }

  static ausArgumenten(argumente = process.argv): AppZugang {
    const stelle = argumente.indexOf("--zugang");
    const datei = stelle >= 0 ? argumente[stelle + 1] : undefined;
    if (!datei) throw new Error("Der ADT-MCP braucht --zugang <datei>. Er wird von der App eingetragen und gestartet.");
    return new AppZugang(datei);
  }

  async konfiguration(): Promise<AdtLaufzeitKonfiguration> {
    return this.anfrage("GET", "/api/adt/intern/konfiguration");
  }

  /**
   * Das SSO-Cookie. `abgelaufen`: das Cookie, mit dem SAP gerade abgewiesen hat – dann meldet die
   * App neu an (Edge geht auf), außer ein anderer Prozess hat das inzwischen schon getan.
   */
  async cookie(abgelaufen?: string): Promise<string> {
    const { cookie } = await this.anfrage<{ cookie: string }>("POST", "/api/adt/intern/cookie", { abgelaufen: abgelaufen ?? null });
    return cookie;
  }

  private async anfrage<T>(methode: string, pfad: string, inhalt?: unknown): Promise<T> {
    let zugang: Zugang;
    try {
      zugang = JSON.parse(fs.readFileSync(this.datei, "utf8"));
    } catch {
      throw new Error("Die App ist nicht erreichbar (Zugangsdatei fehlt). Läuft ABAP-HARNESS?");
    }
    const antwort = await mitWiederholung(zugang.adresse, () =>
      fetch(`${zugang.adresse}${pfad}`, {
        method: methode,
        headers: { "Content-Type": "application/json", [schluesselKopf]: zugang.schluessel },
        ...(inhalt === undefined ? {} : { body: JSON.stringify(inhalt) }),
      }),
    );
    const daten = await antwort.json().catch(() => ({}));
    if (!antwort.ok) throw new Error(daten.meldung ?? `Fehler ${antwort.status} von der App`);
    return daten as T;
  }
}

/** Wartezeiten vor dem 2. und 3. Versuch */
const wartezeitenMs = [300, 1500];

/**
 * Beim ersten Tool-Aufruf scheiterte die Anfrage an die App (am Firmenrechner beobachtet), beim zweiten
 * nicht. Ursache: Zwischen der ersten Anfrage (Konfiguration) und der zweiten (Cookie) lädt der Prozess
 * die SAP-Bibliothek – das blockiert ihn ein paar Sekunden. Inzwischen schließt die App die offen
 * gehaltene Verbindung, und die zweite Anfrage geht auf die tote Verbindung. Ein neuer Versuch baut eine
 * frische auf. Wiederholt wird nur, wenn die App gar nicht geantwortet hat; das ist für beide Anfragen
 * unschädlich (das Cookie holt die App ohnehin nur einmal, eine laufende Anmeldung wird abgewartet).
 */
async function mitWiederholung(adresse: string, anfrage: () => Promise<Response>): Promise<Response> {
  for (let versuch = 0; ; versuch++) {
    try {
      return await anfrage();
    } catch (fehler) {
      if (versuch >= wartezeitenMs.length) {
        const ursache = (fehler as Error & { cause?: Error })?.cause?.message ?? (fehler as Error)?.message ?? String(fehler);
        throw new Error(`Die App ist unter ${adresse} nicht erreichbar (${ursache}). Läuft ABAP-HARNESS?`);
      }
      await new Promise((r) => setTimeout(r, wartezeitenMs[versuch]));
    }
  }
}
