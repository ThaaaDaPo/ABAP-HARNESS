// Die Outlook-Einstellung (Seite MCP-Server → Outlook): Übungspostfach oder das klassische Outlook über COM.
// Liegt in der Datenbank (app_einstellungen) wie die ADT-Einstellung, damit sie sich in der App ändern lässt.
import type { OutlookKonfiguration } from "../../gemeinsam/typen.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";

const schluessel = "outlook";

export const standardKonfiguration: OutlookKonfiguration = { gegenstelle: "simulation" };

export function ladeKonfiguration(db: Datenbank): OutlookKonfiguration {
  const zeile = db.prepare(`SELECT wert FROM app_einstellungen WHERE schluessel = ?`).get(schluessel) as { wert: string } | undefined;
  return { ...standardKonfiguration, ...(zeile ? JSON.parse(zeile.wert) : {}) };
}

export function speichereKonfiguration(db: Datenbank, konfiguration: OutlookKonfiguration): void {
  db.prepare(`INSERT INTO app_einstellungen (schluessel, wert) VALUES (?, ?) ON CONFLICT (schluessel) DO UPDATE SET wert = excluded.wert`).run(
    schluessel,
    JSON.stringify(konfiguration),
  );
}

/** Prüft, was aus dem Formular kommt. */
export function pruefeKonfiguration(roh: any): OutlookKonfiguration {
  return { gegenstelle: roh?.gegenstelle === "outlook" ? "outlook" : "simulation" };
}
