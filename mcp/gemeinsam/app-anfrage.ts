// Eingebaute MCP-Server (ADT, Outlook) holen ihre Konfiguration bei der App. Sie laufen als eigene Prozesse
// (Copilot startet sie je Sitzung); wo die App erreichbar ist und mit welchem Schlüssel, steht in einer
// Zugangsdatei, die die App bei jedem Start schreibt. Ihr Pfad kommt als Argument: --zugang <pfad>.
import fs from "node:fs";

interface Zugang {
  adresse: string;
  schluessel: string;
}

/** Name des Kopfes, der den Schlüssel trägt – die App prüft ihn bei jeder internen Anfrage. */
export const schluesselKopf = "x-harness-schluessel";

/** Der Pfad hinter --zugang. `server`: Name für die Fehlermeldung, z. B. „Der ADT-MCP“. */
export function zugangsDateiAusArgumenten(server: string, argumente = process.argv): string {
  const stelle = argumente.indexOf("--zugang");
  const datei = stelle >= 0 ? argumente[stelle + 1] : undefined;
  if (!datei) throw new Error(`${server} braucht --zugang <datei>. Er wird von der App eingetragen und gestartet.`);
  return datei;
}

/** Eine Anfrage an die App, mit dem Schlüssel aus der Zugangsdatei. */
export async function frageApp<T>(zugangsDatei: string, methode: string, pfad: string, inhalt?: unknown): Promise<T> {
  let zugang: Zugang;
  try {
    zugang = JSON.parse(fs.readFileSync(zugangsDatei, "utf8"));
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

/** Wartezeiten vor dem 2. und 3. Versuch */
const wartezeitenMs = [300, 1500];

/**
 * Beim ersten Tool-Aufruf scheiterte die Anfrage an die App (am Firmenrechner beobachtet), beim zweiten
 * nicht. Ursache: Zwischen der ersten Anfrage (Konfiguration) und der zweiten (Cookie) lädt der ADT-MCP
 * die SAP-Bibliothek – das blockiert ihn ein paar Sekunden. Inzwischen schließt die App die offen
 * gehaltene Verbindung, und die zweite Anfrage geht auf die tote Verbindung. Ein neuer Versuch baut eine
 * frische auf. Wiederholt wird nur, wenn die App gar nicht geantwortet hat; das ist für alle Anfragen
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
