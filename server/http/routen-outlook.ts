// HTTP-Schnittstelle für den Outlook-MCP.
// - Für die Oberfläche: Einstellung ansehen und ändern, Verbindung testen.
// - Intern für die Outlook-MCP-Prozesse: die Einstellung. Nur mit dem Schlüssel aus der Zugangsdatei
//   (outlook-einrichten.ts).
import path from "node:path";
import { Router, type NextFunction, type Request, type Response } from "express";
import type { OutlookLaufzeitKonfiguration, OutlookUebersicht } from "../../gemeinsam/typen.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import type { Einstellungen } from "../einstellungen.ts";
import { Fehler } from "../fehler.ts";
import { outlookOrdner } from "../outlook/outlook-einrichten.ts";
import { ladeKonfiguration, pruefeKonfiguration, speichereKonfiguration } from "../outlook/outlook-konfiguration.ts";
import { testeVerbindung } from "../outlook/verbindung-testen.ts";

/** Muss zu mcp/gemeinsam/app-anfrage.ts passen */
const schluesselKopf = "x-harness-schluessel";

export function routenOutlook(db: Datenbank, einstellungen: Einstellungen, schluessel: string): Router {
  const router = Router();
  const uebersicht = (): OutlookUebersicht => ({ konfiguration: ladeKonfiguration(db), windows: process.platform === "win32" });
  const simulationsDatei = path.join(outlookOrdner(einstellungen), "uebungspostfach.json");

  router.get("/", (_anfrage, antwort) => {
    antwort.json(uebersicht());
  });

  // Gilt sofort, auch in laufenden Chats: Der Outlook-MCP fragt die Einstellung bei jedem Aufruf ab.
  router.put("/", (anfrage, antwort) => {
    speichereKonfiguration(db, pruefeKonfiguration(anfrage.body));
    antwort.json(uebersicht());
  });

  router.post("/verbindung-testen", async (_anfrage, antwort) => {
    antwort.json({ text: await testeVerbindung(ladeKonfiguration(db), simulationsDatei) });
  });

  // --- Intern, nur für die Outlook-MCP-Prozesse ---

  const nurMitSchluessel = (anfrage: Request, _antwort: Response, weiter: NextFunction) => {
    if (anfrage.get(schluesselKopf) !== schluessel) throw new Fehler(403, "Kein Zugang.");
    weiter();
  };

  router.get("/intern/konfiguration", nurMitSchluessel, (_anfrage, antwort) => {
    const konfiguration: OutlookLaufzeitKonfiguration = {
      ...ladeKonfiguration(db),
      workspaceOrdner: einstellungen.workspaceOrdner,
      simulationsDatei,
    };
    antwort.json(konfiguration);
  });

  return router;
}
