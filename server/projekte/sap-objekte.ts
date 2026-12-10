// sap-objekte.md ohne KI pflegen: Behält David im Projekt-Chat eine ADT-Änderung (Keep), trägt die App das
// Objekt selbst ein – Name, Art und Paket stehen im Änderungssatz, dafür braucht es kein Modell (E-130).
// Die Rolle im Projekt kennt die App nicht; die ergänzt der Agent oder David.
import fs from "node:fs";
import path from "node:path";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { projektDerAufgabe } from "../datenbank/aufgaben.ts";
import { holeProjekt } from "../datenbank/projekte.ts";
import { projektOrdnerVon } from "./projekt-ordner.ts";

export const sapObjekteDatei = "sap-objekte.md";

const kopfzeile = "| Objekt | Art | Paket | Rolle im Projekt |";
const trennzeile = "|---|---|---|---|";

export interface SapObjekt {
  name: string;
  /** z. B. "CLAS/OC"; leer, wenn unbekannt (Keep eines Entwurfs ohne Änderungssatz) */
  art: string;
  paket: string;
}

/** Steht das Objekt schon in der Tabelle? (erste Spalte, ohne Groß/Klein, auch mit `code`-Schreibweise) */
function stehtDrin(inhalt: string, name: string): boolean {
  const gesucht = name.toUpperCase();
  return inhalt
    .split("\n")
    .filter((z) => z.trim().startsWith("|"))
    .some((z) => z.split("|")[1]?.replace(/`/g, "").trim().toUpperCase() === gesucht);
}

/**
 * Hängt das Objekt als Zeile an die Tabelle an – direkt hinter ihre letzte Zeile. Fehlt die Tabelle (Datei
 * gelöscht oder umgebaut), kommt eine neue ans Ende. False, wenn das Objekt schon drinsteht.
 */
export function trageObjektEin(inhalt: string, objekt: SapObjekt, vermerk: string): { inhalt: string; neu: boolean } {
  if (stehtDrin(inhalt, objekt.name)) return { inhalt, neu: false };
  const zeile = `| ${objekt.name} | ${objekt.art || "–"} | ${objekt.paket || "–"} | (${vermerk}) |`;
  const zeilen = inhalt.replace(/\s+$/, "").split("\n");
  const kopf = zeilen.findIndex((z) => z.trim().toLowerCase().startsWith("| objekt |"));
  if (kopf === -1) {
    const basis = inhalt.trim() ? inhalt.replace(/\s+$/, "") : "# SAP-Objekte";
    return { inhalt: `${basis}\n\n${kopfzeile}\n${trennzeile}\n${zeile}\n`, neu: true };
  }
  let ende = kopf;
  while (ende + 1 < zeilen.length && zeilen[ende + 1].trim().startsWith("|")) ende++;
  zeilen.splice(ende + 1, 0, zeile);
  return { inhalt: `${zeilen.join("\n")}\n`, neu: true };
}

/**
 * Nach einem Keep: Gehört der Chat zu einem Projekt, das Objekt in dessen sap-objekte.md eintragen.
 * Gibt einen Satz für Chat und Agent zurück – oder null, wenn nichts eingetragen wurde.
 */
export function trageNachKeepEin(db: Datenbank, workspaceOrdner: string, aufgabeId: string, objekt: SapObjekt): string | null {
  const projektId = projektDerAufgabe(db, aufgabeId);
  if (!projektId || !holeProjekt(db, projektId)) return null;
  const datei = path.join(projektOrdnerVon(workspaceOrdner, projektId), sapObjekteDatei);
  // Der Keep in SAP ist schon gelaufen – scheitert nur die Datei (z. B. in Windows gesperrt), wird das gemeldet, nicht geworfen
  try {
    const bisher = fs.existsSync(datei) ? fs.readFileSync(datei, "utf8") : "";
    const datum = new Date().toISOString().slice(0, 10);
    const { inhalt, neu } = trageObjektEin(bisher, objekt, `von der App bei Keep am ${datum} eingetragen, Rolle noch offen`);
    if (!neu) return null;
    fs.mkdirSync(path.dirname(datei), { recursive: true });
    fs.writeFileSync(datei, inhalt, "utf8");
    return `${objekt.name} steht jetzt in ${sapObjekteDatei} des Projekts.`;
  } catch (e) {
    return `${objekt.name} konnte nicht in ${sapObjekteDatei} eingetragen werden: ${(e as Error).message}`;
  }
}
