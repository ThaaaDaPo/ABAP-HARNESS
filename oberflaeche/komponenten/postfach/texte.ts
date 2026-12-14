// Kurze Texte für das Postfach: Status erledigter Einträge, Reiter, Quelle.
import type { PostfachEintrag, PostfachStatus } from "../../../gemeinsam/typen.ts";

/** Was mit einem erledigten Eintrag geschehen ist. Abgelehnte Rückfragen heißen „nicht beantwortet“. */
export function statusText(e: PostfachEintrag): string {
  const texte: Record<PostfachStatus, string> = {
    offen: "offen",
    fehlgeschlagen: "fehlgeschlagen",
    freigegeben: "freigegeben",
    verworfen: e.art === "rueckfrage" ? "nicht beantwortet" : "abgelehnt",
    aenderung_angefordert: "Änderung gewünscht",
    beantwortet: "beantwortet",
    zur_kenntnis: "gelesen",
  };
  return texte[e.status];
}

export const istOffen = (e: PostfachEintrag) => e.status === "offen" || e.status === "fehlgeschlagen";

/** Die Frage einer Rückfrage */
export function frageVon(e: PostfachEintrag): string {
  return String((e.argumente as { frage?: string } | null)?.frage ?? "");
}

/** Erste Zeile eines Texts ohne Markdown-Zeichen am Anfang – als Vorschau in einer Zeile */
export function ersteZeile(text: string): string {
  const zeile = text.split("\n").find((z) => z.trim()) ?? "";
  return zeile.replace(/^[#>*\-\s]+/, "").trim();
}
