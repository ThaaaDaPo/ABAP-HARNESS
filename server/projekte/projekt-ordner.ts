// Der Ordner eines Projekts: <workspace>/projekte/<id>. Darin das Gedächtnis – Markdown-Dateien, die über
// Chats hinweg gelten – und die Quellen, die David hochlädt:
//
//   PROJEKT.md          Ziel, aktueller Stand, nächste Schritte, Inhaltsverzeichnis. Jeder Agent bekommt sie ganz.
//   entscheidungen.md   was entschieden ist
//   offene-fragen.md    was noch zu klären ist
//   sap-objekte.md      welche SAP-Objekte zum Projekt gehören – in Eclipse gibt es diese Grenze nicht
//   notizen/*.md        Erkenntnisse und Details
//   quellen/            hochgeladene Dateien (Original und ausgelesener Text daneben), nur lesen
//
// Alle Pfade kommen von außen (Agent, Oberfläche) – sie werden hier geprüft, damit niemand aus dem
// Projektordner heraus liest oder schreibt.
import fs from "node:fs";
import path from "node:path";
import { hauptDatei, type Projekt, type ProjektDatei } from "../../gemeinsam/projekt.ts";
import { Fehler } from "../fehler.ts";

export const quellenOrdner = "quellen";
export const notizenOrdner = "notizen";

/** Größte Gedächtnis-Datei, die ein Agent oder David schreiben darf */
const maxGedaechtnisZeichen = 200_000;

export function projektOrdnerVon(workspaceOrdner: string, projektId: string): string {
  return path.join(workspaceOrdner, "projekte", projektId);
}

/** Die Dateien, mit denen ein Projekt beginnt. Bestehende Dateien bleiben unberührt. */
export function legeOrdnerAn(ordner: string, projekt: Projekt): void {
  fs.mkdirSync(path.join(ordner, notizenOrdner), { recursive: true });
  fs.mkdirSync(path.join(ordner, quellenOrdner), { recursive: true });
  const datum = projekt.erstelltAm.slice(0, 10);
  const vorlagen: Record<string, string> = {
    [hauptDatei]: [
      `# ${projekt.name}`,
      "",
      projekt.beschreibung || "(Noch keine Beschreibung.)",
      "",
      "## Ziel",
      "",
      "(noch offen)",
      "",
      "## Aktueller Stand",
      "",
      `${datum}: Projekt angelegt, noch keine Arbeit.`,
      "",
      "## Nächste Schritte",
      "",
      "- Ziel klären",
      "",
      "## Dateien",
      "",
      "- entscheidungen.md – was entschieden ist",
      "- offene-fragen.md – was noch zu klären ist",
      "- sap-objekte.md – SAP-Objekte des Projekts",
      "- notizen/ – Erkenntnisse und Details",
      "- quellen/ – hochgeladene Unterlagen (nur lesen)",
      "",
    ].join("\n"),
    "entscheidungen.md": "# Entscheidungen\n\n| Datum | Entscheidung | Begründung / Quelle |\n|---|---|---|\n",
    "offene-fragen.md": "# Offene Fragen\n\n(keine)\n",
    "sap-objekte.md": "# SAP-Objekte\n\n| Objekt | Art | Paket | Rolle im Projekt |\n|---|---|---|---|\n",
  };
  for (const [name, inhalt] of Object.entries(vorlagen)) {
    const ziel = path.join(ordner, name);
    if (!fs.existsSync(ziel)) fs.writeFileSync(ziel, inhalt, "utf8");
  }
}

export function loescheOrdner(ordner: string): void {
  fs.rmSync(ordner, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

/** Relativer Pfad mit / – so steht er in Tools und Oberfläche, auch unter Windows */
function relativ(ordner: string, absolut: string): string {
  return path.relative(ordner, absolut).split(path.sep).join("/");
}

/** Absoluter Pfad innerhalb des Projektordners – oder Fehler */
function imOrdner(ordner: string, pfad: string): string {
  const sauber = String(pfad ?? "").trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!sauber) throw new Fehler(400, "Kein Dateiname angegeben.");
  const absolut = path.resolve(ordner, sauber);
  const rel = path.relative(ordner, absolut);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw new Fehler(400, `${pfad} liegt nicht im Projekt.`);
  return absolut;
}

const istQuelle = (rel: string) => rel === quellenOrdner || rel.startsWith(`${quellenOrdner}/`);

/**
 * Darf hier Gedächtnis geschrieben werden? Nur Markdown, im Projektordner selbst oder unter notizen/ –
 * Quellen bleiben, wie David sie hochgeladen hat.
 */
function gedaechtnisPfad(ordner: string, pfad: string): string {
  const absolut = imOrdner(ordner, pfad);
  const rel = relativ(ordner, absolut);
  if (istQuelle(rel)) throw new Fehler(400, "Quellen sind schreibgeschützt. Erkenntnisse daraus gehören nach notizen/.");
  if (!rel.toLowerCase().endsWith(".md")) throw new Fehler(400, "Das Gedächtnis besteht aus Markdown-Dateien (.md).");
  const teile = rel.split("/");
  if (teile.length > 2 || (teile.length === 2 && teile[0] !== notizenOrdner)) throw new Fehler(400, "Gedächtnis-Dateien liegen im Projekt selbst oder unter notizen/.");
  return absolut;
}

/** Alle Dateien des Projekts, Gedächtnis zuerst (PROJEKT.md ganz oben), dann die Quellen */
export function listeDateien(ordner: string): ProjektDatei[] {
  if (!fs.existsSync(ordner)) return [];
  const gefunden: ProjektDatei[] = [];
  const durchsuche = (verzeichnis: string) => {
    for (const eintrag of fs.readdirSync(verzeichnis, { withFileTypes: true })) {
      const absolut = path.join(verzeichnis, eintrag.name);
      if (eintrag.isDirectory()) {
        durchsuche(absolut);
        continue;
      }
      const rel = relativ(ordner, absolut);
      const quelle = istQuelle(rel);
      // Der ausgelesene Text einer Quelle (spec.docx.txt) steht bei ihr, nicht als eigene Datei
      if (quelle && rel.endsWith(".txt") && fs.existsSync(absolut.slice(0, -4))) continue;
      const info = fs.statSync(absolut);
      gefunden.push({
        pfad: rel,
        groesse: info.size,
        art: quelle ? "quelle" : "gedaechtnis",
        textPfad: quelle && fs.existsSync(`${absolut}.txt`) ? `${rel}.txt` : null,
        geaendertAm: info.mtime.toISOString(),
      });
    }
  };
  durchsuche(ordner);
  const rang = (d: ProjektDatei) => (d.pfad === hauptDatei ? 0 : d.art === "gedaechtnis" ? (d.pfad.includes("/") ? 2 : 1) : 3);
  return gefunden.sort((a, b) => rang(a) - rang(b) || a.pfad.localeCompare(b.pfad));
}

/** Sieht der Inhalt nach Text aus? (Keine Nullbytes am Anfang) */
function istText(daten: Buffer): boolean {
  return !daten.subarray(0, 8000).includes(0);
}

/**
 * Text einer Datei. Bei Quellen, die keine Textdateien sind (Word, Excel …), der ausgelesene Text daneben.
 * Null, wenn es keinen Text gibt (z. B. Bild).
 */
export function leseText(ordner: string, pfad: string): string | null {
  const absolut = imOrdner(ordner, pfad);
  if (!fs.existsSync(absolut) || fs.statSync(absolut).isDirectory()) throw new Fehler(404, `${pfad} gibt es im Projekt nicht.`);
  if (fs.existsSync(`${absolut}.txt`) && istQuelle(relativ(ordner, absolut))) return fs.readFileSync(`${absolut}.txt`, "utf8");
  const daten = fs.readFileSync(absolut);
  return istText(daten) ? daten.toString("utf8") : null;
}

/** Inhalt der Hauptdatei – leer, falls es sie (noch) nicht gibt */
export function leseHauptDatei(ordner: string): string {
  const datei = path.join(ordner, hauptDatei);
  return fs.existsSync(datei) ? fs.readFileSync(datei, "utf8") : "";
}

/** Schreibt eine Gedächtnis-Datei (legt sie an oder ersetzt sie ganz) */
export function schreibeGedaechtnis(ordner: string, pfad: string, inhalt: string): string {
  const absolut = gedaechtnisPfad(ordner, pfad);
  if (inhalt.length > maxGedaechtnisZeichen) throw new Fehler(400, `Zu lang (höchstens ${maxGedaechtnisZeichen} Zeichen). Teile es auf mehrere Dateien unter notizen/ auf.`);
  fs.mkdirSync(path.dirname(absolut), { recursive: true });
  fs.writeFileSync(absolut, inhalt, "utf8");
  return relativ(ordner, absolut);
}

/** Ersetzt eine Textstelle, die genau einmal vorkommt. Gibt den neuen Inhalt zurück. */
export function ersetzeImGedaechtnis(ordner: string, pfad: string, alt: string, neu: string): string {
  const absolut = gedaechtnisPfad(ordner, pfad);
  if (!fs.existsSync(absolut)) throw new Fehler(404, `${pfad} gibt es im Projekt nicht. Neue Dateien mit projekt_schreiben anlegen.`);
  if (!alt) throw new Fehler(400, "Die zu ersetzende Stelle ist leer.");
  const inhalt = fs.readFileSync(absolut, "utf8");
  const anzahl = inhalt.split(alt).length - 1;
  if (anzahl === 0) throw new Fehler(400, `Die Stelle kommt in ${pfad} nicht vor. Erst mit projekt_lesen nachsehen.`);
  if (anzahl > 1) throw new Fehler(400, `Die Stelle kommt in ${pfad} ${anzahl}-mal vor. Mehr Text drumherum angeben, damit sie eindeutig ist.`);
  const ergebnis = inhalt.replace(alt, () => neu);
  fs.writeFileSync(absolut, ergebnis, "utf8");
  return ergebnis;
}

/** Löscht eine Datei (David auf der Projektseite). PROJEKT.md bleibt immer. */
export function loescheDatei(ordner: string, pfad: string): void {
  const absolut = imOrdner(ordner, pfad);
  const rel = relativ(ordner, absolut);
  if (rel === hauptDatei) throw new Fehler(400, `${hauptDatei} gehört zu jedem Projekt und lässt sich nicht löschen.`);
  if (!fs.existsSync(absolut) || fs.statSync(absolut).isDirectory()) throw new Fehler(404, `${pfad} gibt es im Projekt nicht.`);
  fs.rmSync(absolut);
  if (istQuelle(rel)) fs.rmSync(`${absolut}.txt`, { force: true });
}

/** Absoluter Pfad einer Datei zum Herunterladen */
export function dateiZumHerunterladen(ordner: string, pfad: string): string {
  const absolut = imOrdner(ordner, pfad);
  if (!fs.existsSync(absolut) || fs.statSync(absolut).isDirectory()) throw new Fehler(404, `${pfad} gibt es im Projekt nicht.`);
  return absolut;
}

export interface Fundstelle {
  pfad: string;
  zeile: number;
  text: string;
}

/** Sucht Text (ohne Groß/Klein) in allen lesbaren Dateien – Gedächtnis und Quellen */
export function suche(ordner: string, suchtext: string, max = 60): Fundstelle[] {
  const gesucht = suchtext.trim().toLowerCase();
  if (!gesucht) return [];
  const funde: Fundstelle[] = [];
  for (const datei of listeDateien(ordner)) {
    let text: string | null = null;
    try {
      text = leseText(ordner, datei.pfad);
    } catch {
      continue;
    }
    if (text === null) continue;
    const zeilen = text.split("\n");
    for (let i = 0; i < zeilen.length && funde.length < max; i++) {
      if (zeilen[i].toLowerCase().includes(gesucht)) funde.push({ pfad: datei.pfad, zeile: i + 1, text: zeilen[i].trim().slice(0, 300) });
    }
    if (funde.length >= max) break;
  }
  return funde;
}
