// Zeiten im Outlook-MCP: immer Ortszeit, ohne Zeitzone, als Text yyyy-MM-ddTHH:mm:ss. So rechnet Outlook
// selbst (die Zeitzone des Rechners), und so lassen sich Zeiten als Text vergleichen.
import { ToolFehler } from "../gemeinsam/mini-server.ts";

const zweistellig = (zahl: number) => String(zahl).padStart(2, "0");

export function alsText(datum: Date): string {
  return (
    `${datum.getFullYear()}-${zweistellig(datum.getMonth() + 1)}-${zweistellig(datum.getDate())}` +
    `T${zweistellig(datum.getHours())}:${zweistellig(datum.getMinutes())}:${zweistellig(datum.getSeconds())}`
  );
}

export function alsDatum(text: string): Date {
  const [tag, uhr = "00:00:00"] = text.split("T");
  const [j, m, t] = tag.split("-").map(Number);
  const [h, mi, s = 0] = uhr.split(":").map(Number);
  return new Date(j, m - 1, t, h, mi, s);
}

export function plusMinuten(text: string, minuten: number): string {
  return alsText(new Date(alsDatum(text).getTime() + minuten * 60_000));
}

export function plusTage(text: string, tage: number): string {
  const datum = alsDatum(text);
  datum.setDate(datum.getDate() + tage);
  return alsText(datum);
}

/** Mitternacht des Tages */
export function tagesbeginn(text: string): string {
  return `${text.slice(0, 10)}T00:00:00`;
}

export function jetzt(): string {
  return alsText(new Date());
}

/**
 * Eine Zeitangabe des Agenten: 2026-12-14, 2026-12-14T09:30, 2026-12-14 09:30 (Sekunden erlaubt).
 * Ohne Uhrzeit gilt 00:00. Leer = null.
 */
export function leseZeit(wert: unknown, feld: string): string | null {
  const text = String(wert ?? "").trim();
  if (!text) return null;
  const treffer = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(text);
  if (!treffer) throw new ToolFehler(`${feld}: „${text}“ verstehe ich nicht. Bitte so angeben: 2026-12-14 oder 2026-12-14T09:30 (Ortszeit).`);
  const [, j, m, t, h = "0", mi = "0", s = "0"] = treffer;
  const datum = new Date(Number(j), Number(m) - 1, Number(t), Number(h), Number(mi), Number(s));
  // new Date rechnet den 31.02. still in den März um – das wäre ein falscher Termin
  if (datum.getMonth() !== Number(m) - 1 || datum.getDate() !== Number(t) || Number(h) > 23 || Number(mi) > 59) {
    throw new ToolFehler(`${feld}: „${text}“ ist kein gültiges Datum.`);
  }
  return alsText(datum);
}

/** Wie leseZeit, aber ein Datum ohne Uhrzeit zählt ganz mit: „bis 2026-12-14“ = bis zum Ende des Tages. */
export function leseBis(wert: unknown, feld: string): string | null {
  const zeit = leseZeit(wert, feld);
  if (zeit === null) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(String(wert).trim()) ? plusTage(zeit, 1) : zeit;
}

const wochentage = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const wochentageLang = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];

/** „Mo 14.12.2026 09:30“ – für den Agenten lesbar, mit Wochentag */
export function anzeige(text: string, mitUhrzeit = true): string {
  const datum = alsDatum(text);
  const tag = `${wochentage[datum.getDay()]} ${zweistellig(datum.getDate())}.${zweistellig(datum.getMonth() + 1)}.${datum.getFullYear()}`;
  return mitUhrzeit ? `${tag} ${uhrzeit(text)}` : tag;
}

export function uhrzeit(text: string): string {
  return text.slice(11, 16);
}

/** „Heute ist Montag, 14.12.2026, 09:30 Uhr.“ – der Agent kennt das Datum sonst nicht sicher. */
export function heuteSatz(): string {
  const datum = new Date();
  const text = alsText(datum);
  return `Heute ist ${wochentageLang[datum.getDay()]}, ${anzeige(text, false).slice(3)}, ${uhrzeit(text)} Uhr.`;
}
