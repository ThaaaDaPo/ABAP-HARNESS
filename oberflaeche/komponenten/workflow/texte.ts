// Anzeigetexte rund um Workflows – an einer Stelle, damit Builder, Lauf-Ansicht und Chat-Karte dieselben
// Wörter benutzen.
import type { FehlerArt, LaufStatus, SchrittStatus } from "../../../gemeinsam/workflow/typen.ts";

export const laufStatusText: Record<LaufStatus, string> = {
  laeuft: "läuft",
  wartet: "wartet auf dich",
  erfolgreich: "erfolgreich",
  fehlgeschlagen: "fehlgeschlagen",
  abgebrochen: "abgebrochen",
  unterbrochen: "unterbrochen",
};

/** Status eines Bausteins in der Anzeige; „bereit“ = noch nicht dran */
export type AnzeigeStatus = SchrittStatus | "bereit";

export const schrittStatusText: Record<AnzeigeStatus, string> = {
  bereit: "noch nicht dran",
  laeuft: "läuft",
  wartet: "wartet auf dich",
  fertig: "erfolgreich",
  fehler: "fehlgeschlagen",
  abgebrochen: "abgebrochen",
};

/** Auch Auslöser aus früheren Versionen (workflow, test) – Läufe bleiben sichtbar */
const ausloeserTexte: Record<string, string> = {
  manuell: "manuell",
  agent: "durch Agent",
  zeitplan: "Zeitplan",
  workflow: "aus Workflow",
  test: "Test",
};
export const ausloeserText = (ausloeser: string) => ausloeserTexte[ausloeser] ?? ausloeser;

/** Auch Fehlerarten aus früheren Versionen */
const fehlerArtTexte: Record<FehlerArt | string, string> = {
  technisch: "technischer Fehler",
  validierung: "Ergebnis passt nicht",
  abbruch: "Abbruch",
  eingabe: "fehlende Daten",
  zeitlimit: "Zeitlimit",
};
export const fehlerArtText = (art: string) => fehlerArtTexte[art] ?? art;

/** Wert für die Anzeige: Texte direkt, alles andere als eingerücktes JSON */
export const alsAnzeige = (wert: unknown) => (typeof wert === "string" ? wert : JSON.stringify(wert, null, 2));

/** Dauer zwischen zwei Zeitpunkten, kurz */
export function dauerText(von: string, bis: string | null): string {
  const ms = (bis ? new Date(bis).getTime() : Date.now()) - new Date(von).getTime();
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}
