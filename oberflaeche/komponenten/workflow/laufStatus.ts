// Status je Baustein aus dem Protokoll eines Laufs – für die Fläche (Builder und Lauf-Ansicht).
// Stapel zeigen ihren Fortschritt („3/5 erledigt“), Orchestratoren, welche Agenten sie beauftragt haben.
import type { LaufSchritt } from "../../../gemeinsam/workflow/typen.ts";
import type { LaufStatusAnzeige } from "./leinwand/Leinwand.tsx";
import type { AnzeigeStatus } from "./texte.ts";

export function statusAusSchritten(schritte: LaufSchritt[]): Map<string, LaufStatusAnzeige> {
  const ergebnis = new Map<string, LaufStatusAnzeige>();
  for (const zeile of schritte.filter((s) => s.ebene === 0)) {
    const teile = schritte.filter((s) => s.knotenId === zeile.knotenId && s.ebene > 0);
    // Wartet irgendwo darunter jemand auf David, wartet der Baustein
    const status: AnzeigeStatus = teile.some((s) => s.status === "wartet") ? "wartet" : zeile.status;
    const auftraege = teile.filter((s) => s.typ === "auftrag");
    const agenten = [...new Set(auftraege.map((a) => a.name))].map((name) => {
      const vonIhm = auftraege.filter((a) => a.name === name);
      return { name, status: vonIhm.at(-1)!.status as AnzeigeStatus, anzahl: vonIhm.length };
    });
    const stapel = zeile.meldung && /^\d+\/\d+ erledigt/.test(zeile.meldung) ? zeile.meldung : undefined;
    ergebnis.set(zeile.knotenId, { status, ...(stapel ? { text: stapel } : {}), ...(agenten.length > 0 ? { agenten } : {}) });
  }
  return ergebnis;
}
