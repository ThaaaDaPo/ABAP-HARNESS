// „Verbindung testen“ auf der Seite MCP-Server → Outlook: startet die Gegenstelle einmal selbst (ohne Agent),
// fragt Konto und Posteingang ab und beendet sie wieder. Zeigt, ob COM am Rechner geht.
import type { OutlookKonfiguration } from "../../gemeinsam/typen.ts";
import type { OutlookGegenstelle } from "../../mcp/outlook/gegenstelle.ts";
import { OutlookComGegenstelle } from "../../mcp/outlook/outlook-gegenstelle.ts";
import { SimulierteGegenstelle } from "../../mcp/outlook/simulierte-gegenstelle.ts";
import { Fehler } from "../fehler.ts";

export async function testeVerbindung(konfiguration: OutlookKonfiguration, simulationsDatei: string): Promise<string> {
  if (konfiguration.gegenstelle === "outlook" && process.platform !== "win32") {
    throw new Fehler(400, "Outlook über COM geht nur unter Windows. Hier bitte das Übungspostfach benutzen.");
  }
  const gegenstelle: OutlookGegenstelle =
    konfiguration.gegenstelle === "outlook" ? new OutlookComGegenstelle() : new SimulierteGegenstelle(simulationsDatei);
  try {
    const konto = await gegenstelle.konto();
    const posteingang = (await gegenstelle.ordner()).find((o) => o.pfad.split("/").length === 1 && /^(posteingang|inbox)$/i.test(o.pfad));
    const stand = posteingang ? ` Posteingang: ${posteingang.ungelesen} ungelesen, ${posteingang.gesamt} gesamt.` : "";
    return `Verbunden: ${konto.name}${konto.email ? ` <${konto.email}>` : ""}, Postfach „${konto.postfach}“, ${konto.version}.${stand}`;
  } catch (fehler) {
    throw new Fehler(502, `Outlook nicht erreichbar: ${(fehler as Error).message}`);
  } finally {
    await gegenstelle.beenden();
  }
}
