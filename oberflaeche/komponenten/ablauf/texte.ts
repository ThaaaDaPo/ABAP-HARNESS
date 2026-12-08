// Wörter und Zeichen des Ablauf-Baums – an einer Stelle, damit Lauf-Ansicht und Chat gleich aussehen.
import type { AblaufKnoten, AblaufStatus, FreigabeStand } from "../../../gemeinsam/ablauf.ts";

export const statusText: Record<AblaufStatus, string> = {
  offen: "noch nicht dran",
  laeuft: "arbeitet …",
  wartet: "wartet auf dich",
  fertig: "erledigt",
  fehler: "fehlgeschlagen",
  abgebrochen: "abgebrochen",
};

/** Zeichen auf den Tool-Marken */
export const statusZeichen: Record<AblaufStatus, string> = {
  offen: "○",
  laeuft: "◌",
  wartet: "⏸",
  fertig: "✓",
  fehler: "✗",
  abgebrochen: "⏹",
};

export const freigabeText: Record<FreigabeStand, string> = {
  offen: "wartet auf Freigabe",
  freigegeben: "von dir freigegeben",
  abgelehnt: "abgelehnt",
  aenderung: "Änderung gewünscht",
};

export const typText: Record<string, string> = {
  input: "Input",
  agent: "Agent",
  orchestrator: "Orchestrator",
  output: "Output",
};

/** 0,0123 Credits bzw. 1,25 Credits */
export function creditsText(credits: number): string {
  return `${credits.toLocaleString("de-DE", { maximumFractionDigits: credits < 1 ? 4 : 2 })} Credits`;
}

/** Zugeklappt: was darunter steckt, z. B. „4 Tool-Aufrufe · 2 Aufträge“ */
export function zusammenfassung(kinder: AblaufKnoten[]): string {
  const zaehle = (art: AblaufKnoten["art"]) => kinder.filter((k) => k.art === art).length;
  const teile: string[] = [];
  const mehrzahl = (n: number, eins: string, viele: string) => (n > 0 ? teile.push(`${n} ${n === 1 ? eins : viele}`) : 0);
  mehrzahl(zaehle("element"), "Element", "Elemente");
  mehrzahl(zaehle("auftrag"), "Auftrag", "Aufträge");
  mehrzahl(zaehle("tool"), "Tool-Aufruf", "Tool-Aufrufe");
  mehrzahl(zaehle("rueckfrage"), "Rückfrage", "Rückfragen");
  mehrzahl(zaehle("unterlauf"), "Workflow", "Workflows");
  mehrzahl(zaehle("nachricht"), "Nachricht", "Nachrichten");
  return teile.join(" · ");
}

/** Rückfrage vor dem Abbrechen – je nachdem, was danach passiert */
export function abbruchFrage(knoten: AblaufKnoten): string {
  switch (knoten.art) {
    case "auftrag":
      return `${knoten.titel} abbrechen?\n\nDer Orchestrator erfährt es und macht ohne dieses Ergebnis weiter.`;
    case "element":
      return `${knoten.titel} abbrechen?\n\nDie übrigen Elemente laufen weiter. Abgebrochene lassen sich später mit „Fehlgeschlagene wiederholen“ erneut ausführen.`;
    case "baustein":
      return `„${knoten.titel}“ anhalten?\n\nAlle Agenten darin werden abgebrochen, der Lauf hält dort an. Mit „Erneut versuchen“ geht es später an dieser Stelle weiter; Fertiges bleibt.`;
    case "unterlauf":
      return `Workflow ${knoten.titel} abbrechen?\n\nDer Agent, der ihn gestartet hat, erfährt es.`;
    default:
      return `${knoten.titel} abbrechen?`;
  }
}
