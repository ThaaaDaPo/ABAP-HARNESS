// Texte für geplante Aufgaben: Zeitplan in Worten, Stand eines Laufs, Zeitpunkte, Tool-Namen.
import type { GeplanterZeitplan, LaufStand } from "../../../gemeinsam/geplant.ts";

const tagNamen = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

/** „Mo–Fr um 08:00“, „täglich um 07:30“, „alle 2 Stunden“, „einmalig am 14.12.2026 um 08:00“ */
export function zeitplanText(plan: GeplanterZeitplan): string {
  if (plan.art === "einmalig") {
    const zeitpunkt = new Date(plan.zeitpunkt);
    return `einmalig am ${zeitpunkt.toLocaleDateString("de-DE")} um ${zeitpunkt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`;
  }
  if (plan.art === "intervall") {
    if (plan.minuten % 60 === 0) return plan.minuten === 60 ? "stündlich" : `alle ${plan.minuten / 60} Stunden`;
    return `alle ${plan.minuten} Minuten`;
  }
  return `${tageText(plan.wochentage)} um ${plan.uhrzeit}`;
}

function tageText(tage: number[]): string {
  const sortiert = [...tage].sort();
  if (sortiert.length === 7) return "täglich";
  if (sortiert.join() === "1,2,3,4,5") return "Mo–Fr";
  if (sortiert.join() === "0,6") return "am Wochenende";
  // Sonntag ans Ende, wie im Kalender
  return [...sortiert.filter((t) => t !== 0), ...sortiert.filter((t) => t === 0)].map((t) => tagNamen[t]).join(", ");
}

export const standText: Record<LaufStand, string> = {
  laeuft: "läuft",
  wartet: "wartet auf dich",
  fertig: "fertig",
  fehler: "fehlgeschlagen",
  abgebrochen: "abgebrochen",
};

/** Die Farben der Lauf-Marken von Workflows */
export const standKlasse: Record<LaufStand, string> = {
  laeuft: "laeuft",
  wartet: "wartet",
  fertig: "erfolgreich",
  fehler: "fehlgeschlagen",
  abgebrochen: "abgebrochen",
};

/** „heute 08:00“, „gestern 08:00“, „morgen 08:00“ oder „Mo 14.12. 08:00“ */
export function zeitText(iso: string): string {
  const zeitpunkt = new Date(iso);
  const uhrzeit = zeitpunkt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const tage = Math.round((tagBeginn(zeitpunkt) - tagBeginn(new Date())) / 86_400_000);
  if (tage === 0) return `heute ${uhrzeit}`;
  if (tage === -1) return `gestern ${uhrzeit}`;
  if (tage === 1) return `morgen ${uhrzeit}`;
  return `${tagNamen[zeitpunkt.getDay()]} ${zeitpunkt.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })} ${uhrzeit}`;
}

function tagBeginn(zeitpunkt: Date): number {
  return new Date(zeitpunkt.getFullYear(), zeitpunkt.getMonth(), zeitpunkt.getDate()).getTime();
}

/** "outlook/mail_senden" → "outlook-mail_senden" – so heißt das Tool im Chat und im Postfach */
export function toolName(gesperrt: string): string {
  return gesperrt.replace("/", "-");
}
