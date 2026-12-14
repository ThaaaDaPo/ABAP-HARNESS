// Wie die Nummer eines Änderungssatzes (AdtAenderung) im Ergebnis von adt-speichern bzw. adt-anlegen
// steht. Der ADT-MCP schreibt den Satz, die Oberfläche findet daran den Vergleich und „Rückgängig“.
import type { Ereignis } from "./typen.ts";

export const aenderungsHinweis = (id: string) => `Änderung ${id} (Vergleich und Rückgängig in der App).`;

const muster = /Änderung (\d{8}-\d{6}-[0-9a-f]{4}) \(Vergleich/;

/** Die Nummer des Änderungssatzes aus einem Tool-Ergebnis, sonst null */
export function findeAenderungsId(ergebnis: string): string | null {
  return ergebnis.match(muster)?.[1] ?? null;
}

/**
 * Alle Änderungssätze in diesen Ereignissen: aus eigenen Tool-Aufrufen und aus den Aufträgen, die die
 * Aufgabe selbst erteilt hat (auftrag_ende trägt sie mit) – so kommen sie auch verschachtelt nach oben.
 */
export function aenderungsIdsAus(ereignisse: Ereignis[]): string[] {
  const ids: string[] = [];
  const nimm = (id: string | null) => {
    if (id && !ids.includes(id)) ids.push(id);
  };
  for (const e of ereignisse) {
    if (e.art === "tool_ende" && e.erfolgreich) nimm(findeAenderungsId(e.ergebnis));
    else if (e.art === "auftrag_ende") for (const id of e.aenderungIds ?? []) nimm(id);
  }
  return ids;
}
