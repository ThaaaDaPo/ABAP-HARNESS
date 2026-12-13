// Der ADT-MCP holt Konfiguration und SSO-Cookie bei der App. Er läuft als eigener Prozess (Copilot
// startet ihn je Sitzung), die Anmeldung aber gibt es nur einmal: Die App öffnet Edge, hält das
// Cookie im Speicher und gibt es den ADT-MCP-Prozessen auf Anfrage. So geht Edge nicht für jeden
// Chat neu auf, und ein Passwort gibt es nirgends (nur SSO, E-63).
//
// Wo die App erreichbar ist, steht in der Zugangsdatei (mcp/gemeinsam/app-anfrage.ts, dort auch die
// Wiederholung bei einer toten Verbindung).
import type { AdtLaufzeitKonfiguration } from "../../gemeinsam/typen.ts";
import { frageApp, zugangsDateiAusArgumenten } from "../gemeinsam/app-anfrage.ts";

export class AppZugang {
  private datei: string;

  constructor(datei: string) {
    this.datei = datei;
  }

  static ausArgumenten(argumente = process.argv): AppZugang {
    return new AppZugang(zugangsDateiAusArgumenten("Der ADT-MCP", argumente));
  }

  async konfiguration(): Promise<AdtLaufzeitKonfiguration> {
    return frageApp(this.datei, "GET", "/api/adt/intern/konfiguration");
  }

  /**
   * Das SSO-Cookie. `abgelaufen`: das Cookie, mit dem SAP gerade abgewiesen hat – dann meldet die
   * App neu an (Edge geht auf), außer ein anderer Prozess hat das inzwischen schon getan.
   */
  async cookie(abgelaufen?: string): Promise<string> {
    const { cookie } = await frageApp<{ cookie: string }>(this.datei, "POST", "/api/adt/intern/cookie", { abgelaufen: abgelaufen ?? null });
    return cookie;
  }
}
