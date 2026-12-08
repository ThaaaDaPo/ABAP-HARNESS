// Übergabenotiz (V-10, Weg 2): Lässt sich die gespeicherte Sitzung eines Chats nicht fortsetzen (z. B.
// von Copilot gelöscht oder beschädigt), arbeitet der Agent in einer neuen Sitzung weiter. Damit er nicht
// bei null anfängt, bekommt er vor der nächsten Nachricht eine Notiz: was bisher gesagt und getan wurde –
// gebaut aus dem gespeicherten Verlauf, ohne KI. Lange Ergebnisse sind gekürzt, und bei sehr langen Chats
// zählt das Ende (das Neueste) mehr als der Anfang.
import type { GespeichertesEreignis } from "../../gemeinsam/typen.ts";

/** Höchstens so viele Zeichen – etwa 10 000 Tokens, genug für den Zusammenhang, ohne den Kontext zu füllen */
const hoechstens = 40_000;
const ergebnisKuerzen = 600;
const argumenteKuerzen = 300;

function kuerze(text: string, laenge: number): string {
  const einzeilig = text.trim();
  return einzeilig.length > laenge ? `${einzeilig.slice(0, laenge)} … (gekürzt)` : einzeilig;
}

function zeilen(ereignisse: GespeichertesEreignis[]): string[] {
  const aufrufe = new Map<string, { name: string; argumente: string }>();
  const ergebnis: string[] = [];
  for (const e of ereignisse) {
    switch (e.art) {
      case "nutzer_nachricht":
        ergebnis.push(`Nutzer: ${e.text.trim()}`);
        break;
      case "agent_nachricht":
        ergebnis.push(`Du: ${e.text.trim()}`);
        break;
      case "tool_start":
        aufrufe.set(e.aufrufId, { name: e.toolName, argumente: kuerze(JSON.stringify(e.argumente ?? {}), argumenteKuerzen) });
        break;
      case "tool_ende": {
        const aufruf = aufrufe.get(e.aufrufId);
        if (!aufruf) break;
        ergebnis.push(`Tool ${aufruf.name} ${aufruf.argumente} → ${e.erfolgreich ? "ausgeführt" : "fehlgeschlagen"}: ${kuerze(e.ergebnis, ergebnisKuerzen)}`);
        break;
      }
      case "postfach_aktion":
      case "adt_zurueckgenommen":
      case "adt_behalten":
      case "adt_entwurf_verworfen":
        ergebnis.push(`App: ${e.text}`);
        break;
      case "auftrag_ende":
        ergebnis.push(`Auftrag an einen Agenten ${e.erfolgreich ? "erledigt" : "nicht erledigt"}: ${kuerze(e.ergebnis, ergebnisKuerzen)}`);
        break;
      case "abbruch":
        ergebnis.push(`App: ${e.text}`);
        break;
      case "fehler":
        ergebnis.push(`Fehler: ${kuerze(e.meldung, ergebnisKuerzen)}`);
        break;
    }
  }
  return ergebnis;
}

/** Die Notiz für den Anfang der nächsten Nachricht. Null, wenn es noch nichts zu übergeben gibt. */
export function uebergabenotiz(ereignisse: GespeichertesEreignis[], grund: string): string | null {
  const alle = zeilen(ereignisse);
  if (alle.length === 0) return null;
  // Von hinten auffüllen: das Neueste ist am wichtigsten
  const genommen: string[] = [];
  let laenge = 0;
  for (let i = alle.length - 1; i >= 0 && laenge + alle[i].length <= hoechstens; i--) {
    genommen.unshift(alle[i]);
    laenge += alle[i].length + 1;
  }
  const weggelassen = alle.length - genommen.length;
  return [
    `[Übergabenotiz der App: Deine bisherige Sitzung ließ sich nicht fortsetzen (${kuerze(grund, 200)}). Du arbeitest ab jetzt in einer neuen Sitzung. ` +
      "So lief dieser Chat bisher. Tool-Aufrufe darin sind schon ausgeführt – wiederhole sie nicht, nur um ihr Ergebnis zu sehen; " +
      "lies lieber nach, wenn du den aktuellen Stand brauchst.",
    ...(weggelassen > 0 ? [`(Die ersten ${weggelassen} Einträge sind weggelassen.)`] : []),
    ...genommen,
    "[Ende der Übergabenotiz]",
  ].join("\n");
}
