// Datei-Eingaben beim Start eines Workflows: Der Browser schickt { dateiname, base64 } – beliebige Art.
// Hier wird die Datei abgelegt (<workspace>/workflow-eingaben/<zeit>/eingaben/), ihr Text ausgelesen
// (Office … wie im Chat) und daraus der Eingabewert gemacht, den die Agenten als Daten bekommen.
// Bilder behalten ihren Pfad: Sie gehen später als Bild an jeden Agenten, der die Eingabe bekommt.
import { randomBytes } from "node:crypto";
import path from "node:path";
import type { EingabeDatei } from "../../gemeinsam/workflow/typen.ts";
import { maxDateiZeichen } from "../../gemeinsam/workflow/pruefen.ts";
import { entpacke, legeDateiAb } from "../dateien/ablage.ts";

const istHochgeladen = (wert: unknown): wert is { dateiname: string; base64: string } =>
  typeof wert === "object" && wert !== null && typeof (wert as { base64?: unknown }).base64 === "string" && typeof (wert as { dateiname?: unknown }).dateiname === "string";

/** Ersetzt hochgeladene Dateien in den Eingaben durch ihren Eingabewert; alles andere bleibt, wie es ist. */
export async function bereiteDateiEingabenVor(eingaben: Record<string, unknown>, workspaceOrdner: string): Promise<Record<string, unknown>> {
  const namen = Object.keys(eingaben).filter((name) => istHochgeladen(eingaben[name]));
  if (namen.length === 0) return eingaben;
  // Größen prüfen wie im Chat (je Datei, zusammen, Anzahl)
  const dateien = entpacke(namen.map((name) => ({ name: (eingaben[name] as { dateiname: string }).dateiname, base64: (eingaben[name] as { base64: string }).base64 })));
  const stempel = `${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}-${randomBytes(3).toString("hex")}`;
  const ordner = path.join(workspaceOrdner, "workflow-eingaben", stempel);

  const ergebnis = { ...eingaben };
  for (const [i, name] of namen.entries()) {
    const { datei, text, bild } = await legeDateiAb(ordner, dateien[i].name, dateien[i].daten);
    const voll = text ?? "";
    const wert: EingabeDatei = {
      dateiname: datei.name,
      inhalt: voll.length > maxDateiZeichen ? `${voll.slice(0, maxDateiZeichen)}\n… (gekürzt – die Datei hat ${voll.length.toLocaleString("de-DE")} Zeichen Text)` : voll,
      art: datei.art,
      groesse: datei.groesse,
      pfad: bild ?? path.join(ordner, datei.pfad),
      ...(datei.bildFuersModell ? { bildFuersModell: true } : {}),
      hinweis: datei.hinweis,
    };
    ergebnis[name] = wert;
  }
  return ergebnis;
}
