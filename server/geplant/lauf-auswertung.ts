// Was ein Lauf einer geplanten Aufgabe ergeben hat – aus dem Verlauf seiner Aufgabe, ohne eigenes Protokoll.
// Das Ergebnis ist die letzte Antwort des Agenten. Schreibt David im Lauf weiter (oder beantwortet er dort nach
// einem Neustart eine Rückfrage), ist es die Antwort darauf – der Feed sagt dann, dass weitergeschrieben wurde.
import type { LaufStand } from "../../gemeinsam/geplant.ts";
import type { AufgabenStatus, Ereignis } from "../../gemeinsam/typen.ts";

export interface LaufAuswertung {
  stand: LaufStand;
  ergebnis: string | null;
  meldung: string | null;
  weitergeschrieben: boolean;
}

export function werteLaufAus(ereignisse: Ereignis[], status: AufgabenStatus): LaufAuswertung {
  let ergebnis: string | null = null;
  let meldung: string | null = null;
  // Womit der Lauf zuletzt endete: Antwort, Fehler oder Abbruch – das Letzte zählt
  let ende: "antwort" | "fehler" | "abbruch" | null = null;
  for (const e of ereignisse) {
    if (e.art === "agent_nachricht" && e.text.trim()) {
      ergebnis = e.text;
      ende = "antwort";
    } else if (e.art === "fehler") {
      meldung = e.meldung;
      ende = "fehler";
    } else if (e.art === "abbruch") {
      meldung = e.text;
      ende = "abbruch";
    }
  }

  const stand = standAus(status, ende);
  // Solange der Agent noch arbeitet oder wartet, ist eine Antwort nur ein Zwischentext
  const imGang = stand === "laeuft" || stand === "wartet";
  const weitergeschrieben = ereignisse.filter((e) => e.art === "nutzer_nachricht").length > 1;
  return { stand, ergebnis: imGang ? null : ergebnis, meldung, weitergeschrieben };
}

function standAus(status: AufgabenStatus, ende: "antwort" | "fehler" | "abbruch" | null): LaufStand {
  if (status === "arbeitet" || status === "eingereiht") return "laeuft";
  if (status === "wartet") return "wartet";
  if (status === "abgebrochen" || ende === "abbruch") return "abgebrochen";
  if (ende === "fehler") return "fehler";
  return "fertig";
}
