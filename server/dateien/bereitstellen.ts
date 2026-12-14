// Eine Datei aus dem Arbeitsordner im Chat zum Download anbieten (E-159) – gebraucht von datei_bereitstellen
// sowie word_erstellen, excel_erstellen und powerpoint_erstellen, die ihre Datei gleich mit bereitstellen.
import fs from "node:fs";
import path from "node:path";
import type { Ereignis } from "../../gemeinsam/typen.ts";
import { relativImOrdner } from "./datei-staende.ts";

/** Meldet die Datei als bereitgestellt. Gibt den Text für den Agenten zurück (bei Fehlern mit „Fehler:“ vorn). */
export function stelleBereit(melde: (ereignis: Ereignis) => void, arbeitsordner: string, pfad: string, beschreibung = ""): string {
  const relativ = relativImOrdner(arbeitsordner, pfad);
  if (!relativ) return "Fehler: Die Datei muss im Arbeitsverzeichnis liegen.";
  const absolut = path.resolve(arbeitsordner, relativ);
  if (!fs.existsSync(absolut) || !fs.statSync(absolut).isFile()) return `Fehler: ${relativ} gibt es nicht. Lege die Datei zuerst an.`;
  melde({
    art: "datei_bereitgestellt",
    datei: { pfad: relativ, name: path.basename(relativ), groesse: fs.statSync(absolut).size, beschreibung: beschreibung.trim() || null },
  });
  return `${relativ} steht dem Nutzer im Chat zum Download bereit.`;
}
