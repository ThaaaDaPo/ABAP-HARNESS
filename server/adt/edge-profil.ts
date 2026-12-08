// Das eigene Edge-Profil der App für die SAP-Anmeldung (<daten>/adt/edge-profil) – getrennt von Davids
// normalem Edge. Darin steht, welches Zertifikat Edge ohne Rückfrage wählt. Das ist dieselbe Einstellung,
// die sonst die Gruppenrichtlinie AutoSelectCertificateForUrls setzt; im eigenen Profil braucht es dafür
// keine Administratorrechte. Erst damit kann die Anmeldung unsichtbar im Hintergrund laufen.
//
// Gespeichert wird sie in der Profildatei Default/Preferences unter
// profile.content_settings.exceptions.auto_select_certificate, je Adressmuster ein Filter. Zwei Muster:
// die SAP-Adresse selbst und „*“ – das SSO kann über einen Anmeldedienst auf einem anderen Host laufen,
// und das Profil wird ohnehin nur für die SAP-Anmeldung benutzt.
// Ob Edge die Einstellung aus der Profildatei so übernimmt, lässt sich nur am Firmenrechner prüfen;
// klappt es nicht, öffnet die App Edge wie bisher sichtbar.
import fs from "node:fs";
import path from "node:path";

/** Filter wie bei AutoSelectCertificateForUrls: leer = jedes Zertifikat, sonst nach Aussteller */
function filter(aussteller: string): Record<string, unknown> {
  return aussteller ? { ISSUER: { CN: aussteller } } : {};
}

/** Schreibt die Zertifikatswahl in das Profil. Andere Einstellungen darin bleiben unberührt. */
export function setzeZertifikatswahl(profilOrdner: string, sapAdresse: string, aussteller: string): void {
  const datei = path.join(profilOrdner, "Default", "Preferences");
  fs.mkdirSync(path.dirname(datei), { recursive: true });
  let einstellungen: any = {};
  try {
    einstellungen = JSON.parse(fs.readFileSync(datei, "utf8"));
  } catch {
    // Neues Profil oder unlesbar – dann neu
  }
  // Chromium zählt Zeit in Mikrosekunden seit 1601
  const zeit = String((Date.now() + 11_644_473_600_000) * 1000);
  const wert = { last_modified: zeit, setting: { filters: [filter(aussteller)] } };
  const herkunft = new URL(sapAdresse).origin;
  einstellungen.profile ??= {};
  einstellungen.profile.content_settings ??= {};
  einstellungen.profile.content_settings.exceptions ??= {};
  einstellungen.profile.content_settings.exceptions.auto_select_certificate = { [`${herkunft},*`]: wert, "*,*": wert };
  fs.writeFileSync(datei, JSON.stringify(einstellungen), "utf8");
}

/**
 * Zusätzliche Schalter für Edge: Windows-Anmeldung (Kerberos/NTLM) beim SAP-Host ohne Rückfrage
 * zulassen – manche SSO-Varianten brauchen statt eines Zertifikats genau das.
 */
export function edgeSchalter(sapAdresse: string): string[] {
  const host = new URL(sapAdresse).hostname;
  return [`--auth-server-allowlist=${host}`];
}
