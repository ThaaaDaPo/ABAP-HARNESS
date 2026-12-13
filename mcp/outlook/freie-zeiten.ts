// Freie Zeiten für eine Besprechung: wann sind ich und alle anderen gleichzeitig frei, innerhalb der
// Arbeitszeit? Gerechnet in Viertelstunden. Die eigene Belegung kommt aus dem eigenen Kalender (genau),
// die der anderen aus Frei/Gebucht von Outlook (in halben Stunden ab Mitternacht des ersten Tages).
import type { Belegung } from "./gegenstelle.ts";
import { alsDatum, alsText, tagesbeginn } from "./zeit.ts";

export interface Zeitraum {
  start: string;
  ende: string;
}

export interface FreieZeitenAnfrage {
  von: string;
  bis: string;
  dauerMinuten: number;
  /** "08:00" */
  tagesbeginn: string;
  tagesende: string;
  nurWerktage: boolean;
  /** Eigene Termine, die belegen (nicht als „frei“ angezeigt) */
  eigeneBelegt: Zeitraum[];
  andere: Belegung[];
  anzahl: number;
}

const viertelstunde = 15;

/** Zeichen von Frei/Gebucht, die eine Besprechung nicht verhindern: frei, woanders tätig */
const freiZeichen = new Set(["0", "4"]);

const minutenDesTages = (uhrzeit: string) => {
  const [h, m] = uhrzeit.split(":").map(Number);
  return h * 60 + m;
};

export function findeFreieZeiten(anfrage: FreieZeitenAnfrage): Zeitraum[] {
  const basis = alsDatum(tagesbeginn(anfrage.von));
  const slotStart = (i: number) => new Date(basis.getFullYear(), basis.getMonth(), basis.getDate(), 0, i * viertelstunde);
  const vonMs = alsDatum(anfrage.von).getTime();
  const bisMs = alsDatum(anfrage.bis).getTime();
  const belegt = anfrage.eigeneBelegt.map((z) => [alsDatum(z.start).getTime(), alsDatum(z.ende).getTime()] as const);
  const beginnMin = minutenDesTages(anfrage.tagesbeginn);
  const endeMin = minutenDesTages(anfrage.tagesende);
  const andere = anfrage.andere.filter((b) => b.zeichen !== null).map((b) => b.zeichen!);

  function frei(i: number): boolean {
    const start = slotStart(i);
    const ende = slotStart(i + 1);
    if (start.getTime() < vonMs || ende.getTime() > bisMs) return false;
    if (anfrage.nurWerktage && (start.getDay() === 0 || start.getDay() === 6)) return false;
    const minute = start.getHours() * 60 + start.getMinutes();
    if (minute < beginnMin || minute + viertelstunde > endeMin) return false;
    if (belegt.some(([b, e]) => b < ende.getTime() && e > start.getTime())) return false;
    // Halbe Stunden ab Mitternacht des ersten Tages; über das Ende hinaus ist nichts bekannt – gilt als frei
    return andere.every((zeichen) => {
      const z = zeichen[Math.floor(i / 2)];
      return z === undefined || freiZeichen.has(z);
    });
  }

  const ergebnis: Zeitraum[] = [];
  let anfang: number | null = null;
  const schliesse = (i: number) => {
    if (anfang !== null && (i - anfang) * viertelstunde >= anfrage.dauerMinuten) {
      ergebnis.push({ start: alsText(slotStart(anfang)), ende: alsText(slotStart(i)) });
    }
    anfang = null;
  };
  let i = 0;
  for (; slotStart(i).getTime() < bisMs && ergebnis.length < anfrage.anzahl; i++) {
    if (frei(i)) anfang ??= i;
    else schliesse(i);
  }
  // Ein Zeitraum, der bis zum Ende frei ist, ist noch offen
  if (ergebnis.length < anfrage.anzahl) schliesse(i);
  return ergebnis;
}
