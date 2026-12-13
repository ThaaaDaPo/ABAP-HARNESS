// Benachrichtigungen des Betriebssystems (in Edge unter Windows: die Windows-Benachrichtigung), wenn ein
// Workflow-Lauf oder der Lauf einer geplanten Aufgabe auf David wartet oder fertig ist. Nur, wenn das
// Fenster der App gerade nicht vorne ist – sonst sieht er es ohnehin. Ein Klick darauf holt die App nach
// vorne und zeigt den Lauf.
// Der Browser fragt einmal um Erlaubnis (Knopf in der Navigation); localhost gilt dafür als sicher.
import type { UebersichtsEreignis } from "../../gemeinsam/typen.ts";

const texte: Partial<Record<string, string>> = {
  wartet: "Wartet auf deine Freigabe oder Antwort.",
  erfolgreich: "Ist fertig.",
  fehlgeschlagen: "Ist fehlgeschlagen.",
  abgebrochen: "Wurde abgebrochen.",
};

export type Erlaubnis = "an" | "aus" | "gesperrt" | "nicht_moeglich";

export function erlaubnis(): Erlaubnis {
  if (!("Notification" in window)) return "nicht_moeglich";
  return Notification.permission === "granted" ? "an" : Notification.permission === "denied" ? "gesperrt" : "aus";
}

export async function frageErlaubnis(): Promise<Erlaubnis> {
  if (!("Notification" in window)) return "nicht_moeglich";
  await Notification.requestPermission();
  return erlaubnis();
}

const geplantTexte: Record<string, string> = {
  wartet: "Wartet auf deine Freigabe oder Antwort im Postfach.",
  fertig: "Ist fertig.",
  fehler: "Ist fehlgeschlagen.",
  abgebrochen: "Wurde abgebrochen.",
};

/** Lauf einer geplanten Aufgabe: Klick öffnet ihn auf der Seite „Geplante Aufgaben“ */
export function benachrichtigeGeplant(ereignis: UebersichtsEreignis, zeige: (geplantId: string, aufgabeId: string) => void): void {
  if (ereignis.bereich !== "geplant_status" || erlaubnis() !== "an" || document.hasFocus()) return;
  const meldung = new Notification(ereignis.name, { body: geplantTexte[ereignis.stand], tag: `geplant-${ereignis.aufgabeId}-${ereignis.stand}` });
  meldung.onclick = () => {
    window.focus();
    zeige(ereignis.geplantId, ereignis.aufgabeId);
    meldung.close();
  };
}

export function benachrichtige(ereignis: UebersichtsEreignis, zeigeLauf: (nr: number) => void): void {
  if (ereignis.bereich !== "lauf_status") return;
  const text = texte[ereignis.status];
  if (!text || erlaubnis() !== "an" || document.hasFocus()) return;
  // Gleiches tag: mehrere offene Fenster der App ergeben nur eine Benachrichtigung
  const meldung = new Notification(`${ereignis.workflowName} · Lauf #${ereignis.nr}`, { body: text, tag: `lauf-${ereignis.nr}-${ereignis.status}` });
  meldung.onclick = () => {
    window.focus();
    zeigeLauf(ereignis.nr);
    meldung.close();
  };
}
