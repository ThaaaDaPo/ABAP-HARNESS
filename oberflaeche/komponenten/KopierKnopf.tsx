// Kleiner Knopf, der einen Text in die Zwischenablage legt – für Antworten des Agenten und Abschnitte
// eines Workflow-Ergebnisses. Kopiert wird der Text, wie der Agent ihn geschrieben hat (Markdown), damit
// er sich in Jira, Confluence oder eine Mail weitergeben lässt.
import { useEffect, useState } from "react";

/**
 * Die Zwischenablage-Schnittstelle gibt es nur bei https oder localhost. Ruft jemand die App über die
 * Adresse des Rechners auf, hilft der alte Weg über ein unsichtbares Textfeld.
 */
async function kopiere(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  const feld = document.createElement("textarea");
  feld.value = text;
  feld.style.position = "fixed";
  feld.style.opacity = "0";
  document.body.appendChild(feld);
  feld.select();
  const ok = document.execCommand("copy");
  feld.remove();
  if (!ok) throw new Error("Kopieren nicht möglich");
}

export function KopierKnopf({ text, titel = "Kopieren" }: { text: string; titel?: string }) {
  const [zustand, setZustand] = useState<"bereit" | "kopiert" | "fehler">("bereit");

  // Nach kurzer Zeit wieder das normale Zeichen zeigen
  useEffect(() => {
    if (zustand === "bereit") return;
    const zeit = setTimeout(() => setZustand("bereit"), 1500);
    return () => clearTimeout(zeit);
  }, [zustand]);

  return (
    <button
      type="button"
      className={`knopf-klein kopier-knopf${zustand === "kopiert" ? " kopiert" : ""}`}
      title={zustand === "fehler" ? "Kopieren ging nicht" : titel}
      aria-label={titel}
      onClick={() => kopiere(text).then(() => setZustand("kopiert"), () => setZustand("fehler"))}
    >
      {zustand === "kopiert" ? "✓" : zustand === "fehler" ? "✗" : "⧉"}
    </button>
  );
}
