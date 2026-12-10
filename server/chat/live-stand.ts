// Was in einem laufenden Chat gerade nur live mitläuft: der Text, den der Agent schreibt, sein Denken und
// die aktuelle Absicht. Das steht (noch) nicht im Verlauf. Damit Chats beim Wechseln weiterlaufen, ohne dass
// beim Zurückkommen die halbe Antwort fehlt, merkt sich der Server diesen Stand je Aufgabe und liefert ihn
// beim Öffnen des Chats mit. Die Regeln entsprechen denen der Chat-Seite: Eine fertige Nachricht bzw. ein
// fertiger Gedanke ersetzt das Live-Stück; arbeitet der Agent nicht mehr, ist alles weg.
import type { Ereignis } from "../../gemeinsam/typen.ts";

interface Stand {
  text: string;
  denken: string;
  absicht: string;
}

export class LiveStaende {
  private staende = new Map<string, Stand>();

  nimmAuf(aufgabeId: string, ereignis: Ereignis): void {
    if (ereignis.art === "status") {
      if (ereignis.status !== "arbeitet") this.staende.delete(aufgabeId);
      return;
    }
    const stand = this.staende.get(aufgabeId) ?? { text: "", denken: "", absicht: "" };
    if (ereignis.art === "agent_schreibt") stand.text += ereignis.textTeil;
    else if (ereignis.art === "agent_denkt") stand.denken += ereignis.textTeil;
    else if (ereignis.art === "absicht") stand.absicht = ereignis.text;
    else if (ereignis.art === "agent_nachricht") stand.text = "";
    else if (ereignis.art === "gedanke") stand.denken = "";
    else return;
    this.staende.set(aufgabeId, stand);
  }

  hole(aufgabeId: string): Stand | null {
    return this.staende.get(aufgabeId) ?? null;
  }

  vergiss(aufgabeId: string): void {
    this.staende.delete(aufgabeId);
  }
}
