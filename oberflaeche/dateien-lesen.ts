// Dateien aus dem Browser für den Server vorbereiten: Inhalt als Base64. Gebraucht im Chat (Anhänge)
// und beim Start eines Workflows (Datei-Eingaben).
import type { HochgeladeneDatei } from "../gemeinsam/typen.ts";

/** Wie auf dem Server (server/dateien/ablage.ts) – hier nur, um früh eine verständliche Meldung zu zeigen */
export const maxDateiBytes = 25 * 1024 * 1024;

/** PDFs liest die App nicht aus (E-103) – darum nimmt sie sie gar nicht erst an. */
export const istPdf = (datei: File) => datei.type === "application/pdf" || /\.pdf$/i.test(datei.name);
export const pdfMeldung = "PDFs werden nicht unterstützt – bitte den Text als .txt, .md oder .docx anhängen.";

export function alsBase64(datei: File): Promise<HochgeladeneDatei> {
  return new Promise((erledigt, scheitert) => {
    const leser = new FileReader();
    leser.onload = () => erledigt({ name: datei.name, base64: String(leser.result).replace(/^data:[^,]*,/, "") });
    leser.onerror = () => scheitert(new Error(`${datei.name} ließ sich nicht lesen.`));
    leser.readAsDataURL(datei);
  });
}

export function groessenText(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024).toLocaleString("de-DE")} KB`;
  return `${bytes} Bytes`;
}
