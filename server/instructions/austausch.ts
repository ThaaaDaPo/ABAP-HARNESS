// Import und Export von Instructions und Skills (einzeln):
// - Instruction: eine .md-Datei. Heißt sie nicht *.instructions.md, bekommt sie die Endung beim Import.
// - Skill: ein ZIP (auch .skill) mit dem Skill-Ordner, oder die Dateien eines gewählten Ordners. Die
//   SKILL.md bestimmt, wo der Skill im Archiv bzw. Ordner beginnt; Dateien daneben (scripts/,
//   references/, assets/ …) kommen mit.
// Gibt es Instruction oder Skill schon, meldet der Import das zurück; ersetzt wird nur auf Wunsch.
import fs from "node:fs";
import path from "node:path";
import { leseFrontmatter } from "../../gemeinsam/markdown/kopf.ts";
import { istZip, leseZip, schreibeZip } from "../dateien/zip.ts";
import { Fehler } from "../fehler.ts";
import { durchsuche, instructionEndung, namensMuster, namensRegel, skillOrdner } from "./instructions-ordner.ts";
import { listeDateien, pfadImSkill, skillDatei } from "./skill-dateien.ts";

/** Eine Datei, wie sie hochgeladen wurde (beim Ordner mit Pfad, z. B. "review/scripts/a.mjs") */
export interface ImportDatei {
  pfad: string;
  daten: Buffer;
}

export type ImportErgebnis =
  | { art: "importiert"; was: "instruction" | "skill"; pfad: string }
  /** Gibt es schon – der Import lief nicht. Mit `ersetzen` noch einmal schicken. */
  | { art: "konflikt"; meldung: string };

const maxDateien = 500;
const maxGesamt = 60 * 1024 * 1024;
/** Was Betriebssysteme in Archive und Ordner legen, gehört nicht zum Skill */
const muell = /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini|\.git)(\/|$)/i;

/** Aus beliebigem Text einen erlaubten Namen machen (Kleinbuchstaben, Ziffern, - und _) */
export function alsName(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 60);
}

// ---------------------------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------------------------

/** Der Skill als ZIP: oben der Ordner des Skills, darin alle Dateien */
export function exportiereSkill(ordner: string, pfad: string): { dateiname: string; daten: Buffer } {
  const absolut = skillOrdner(ordner, pfad);
  const name = path.basename(absolut);
  const dateien = [skillDatei, ...listeDateien(absolut).filter((d) => !d.endsWith("/"))];
  const daten = schreibeZip(dateien.map((d) => ({ name: `${name}/${d}`, daten: fs.readFileSync(path.join(absolut, d)) })));
  return { dateiname: `${name}.zip`, daten };
}

// ---------------------------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------------------------

/** Ein hochgeladenes ZIP wird zu seinen Dateien; alles andere bleibt, wie es ist */
function entpacke(dateien: ImportDatei[]): ImportDatei[] {
  if (dateien.length !== 1 || !/\.(zip|skill)$/i.test(dateien[0].pfad) || !istZip(dateien[0].daten)) return dateien;
  let summe = 0;
  return leseZip(dateien[0].daten)
    .filter((e) => !e.name.endsWith("/"))
    .map((e) => {
      const daten = e.lies();
      summe += daten.length;
      if (summe > maxGesamt) throw new Fehler(413, "Das Archiv ist entpackt größer als 60 MB.");
      return { pfad: e.name, daten };
    });
}

/**
 * Importiert eine Instruction (.md) oder einen Skill (ZIP oder Ordner). `name`: anderer Name als im
 * Archiv bzw. in der Datei. `ersetzen`: Vorhandenes gleichen Namens überschreiben.
 */
export function importiere(ordner: string, hochgeladen: ImportDatei[], optionen: { ersetzen?: boolean; name?: string } = {}): ImportErgebnis {
  if (hochgeladen.length === 0) throw new Fehler(400, "Keine Datei gewählt.");
  const dateien = entpacke(hochgeladen.map((d) => ({ pfad: d.pfad.replace(/\\/g, "/").replace(/^\/+/, ""), daten: d.daten }))).filter(
    (d) => !muell.test(d.pfad),
  );
  if (dateien.length > maxDateien) throw new Fehler(413, `Zu viele Dateien (${dateien.length}, höchstens ${maxDateien}).`);
  if (dateien.reduce((s, d) => s + d.daten.length, 0) > maxGesamt) throw new Fehler(413, "Zusammen größer als 60 MB.");

  const mitSkill = dateien.filter((d) => d.pfad.split("/").pop() === skillDatei);
  if (mitSkill.length > 0) return importiereSkill(ordner, dateien, mitSkill, optionen);
  if (dateien.length === 1 && /\.md$/i.test(dateien[0].pfad)) return importiereInstruction(ordner, dateien[0], optionen);
  throw new Fehler(
    400,
    dateien.length === 1
      ? "Importieren lassen sich eine .md-Datei (Instruction) oder ein Skill als .zip/.skill."
      : "Im gewählten Ordner bzw. Archiv liegt keine SKILL.md – das ist kein Skill.",
  );
}

function importiereInstruction(ordner: string, datei: ImportDatei, optionen: { ersetzen?: boolean; name?: string }): ImportErgebnis {
  const dateiname = datei.pfad.split("/").pop()!;
  const name = optionen.name?.trim() || alsName(dateiname.replace(/\.instructions\.md$/i, "").replace(/\.md$/i, ""));
  if (!namensMuster.test(name)) throw new Fehler(400, namensRegel);
  const pfad = `${name}${instructionEndung}`;
  const absolut = path.join(ordner, pfad);
  if (fs.existsSync(absolut) && !optionen.ersetzen) return { art: "konflikt", meldung: `Die Instruction ${pfad} gibt es schon.` };
  fs.writeFileSync(absolut, datei.daten);
  return { art: "importiert", was: "instruction", pfad };
}

function importiereSkill(
  ordner: string,
  dateien: ImportDatei[],
  mitSkill: ImportDatei[],
  optionen: { ersetzen?: boolean; name?: string },
): ImportErgebnis {
  // Die SKILL.md mit dem kürzesten Pfad ist die des Skills; weitere liegen z. B. in Beispielen
  const tiefe = (d: ImportDatei) => d.pfad.split("/").length;
  const haupt = [...mitSkill].sort((a, b) => tiefe(a) - tiefe(b))[0];
  if (mitSkill.filter((d) => tiefe(d) === tiefe(haupt)).length > 1) {
    throw new Fehler(400, "Darin liegen mehrere Skills nebeneinander. Bitte jeden Skill einzeln importieren.");
  }
  const wurzel = haupt.pfad.slice(0, haupt.pfad.length - skillDatei.length);
  const { kopf } = leseFrontmatter(haupt.daten.toString("utf8"));
  const ordnerName = wurzel.replace(/\/$/, "").split("/").pop() ?? "";
  const name = optionen.name?.trim() || alsName(kopf.name || ordnerName || "skill");
  if (!namensMuster.test(name)) throw new Fehler(400, namensRegel);

  // Gibt es den Skill schon – gleicher Ordner oder gleicher Name an anderer Stelle?
  const vorhanden = durchsuche(ordner).skills.find((s) => s.name === name || s.pfad.split("/").pop() === name);
  const ziel = vorhanden ? path.resolve(ordner, vorhanden.pfad) : path.join(ordner, name);
  if (vorhanden && !optionen.ersetzen) return { art: "konflikt", meldung: `Den Skill „${name}“ gibt es schon (${vorhanden.pfad}).` };
  if (!vorhanden && fs.existsSync(ziel)) throw new Fehler(409, `Im Instructions-Ordner gibt es schon einen Ordner ${name}, aber ohne SKILL.md.`);

  // Erst vollständig in einen Nachbarordner schreiben, dann tauschen – so bleibt bei einem Fehler der alte Skill
  const neu = `${ziel}.import-${Date.now()}`;
  try {
    fs.mkdirSync(neu, { recursive: true });
    for (const d of dateien) {
      if (!d.pfad.startsWith(wurzel)) continue;
      const absolut = pfadImSkill(neu, d.pfad.slice(wurzel.length));
      fs.mkdirSync(path.dirname(absolut), { recursive: true });
      fs.writeFileSync(absolut, d.daten);
    }
    setzeNamen(path.join(neu, skillDatei), name);
    if (vorhanden) fs.rmSync(ziel, { recursive: true });
    fs.renameSync(neu, ziel);
  } catch (fehler) {
    fs.rmSync(neu, { recursive: true, force: true });
    throw fehler;
  }
  return { art: "importiert", was: "skill", pfad: path.relative(ordner, ziel).split(path.sep).join("/") };
}

/** Copilot kennt den Skill unter `name:` im Kopf – er muss zum Ordner passen */
function setzeNamen(datei: string, name: string): void {
  const text = fs.readFileSync(datei, "utf8");
  const { kopf } = leseFrontmatter(text);
  if (kopf.name === name) return;
  let neu: string;
  if (/^﻿?---\r?\n/.test(text) && kopf.name !== undefined) neu = text.replace(/^(﻿?---\r?\n[\s\S]*?^name[ \t]*:)[^\r\n]*/m, `$1 ${name}`);
  else if (/^﻿?---\r?\n/.test(text)) neu = text.replace(/^(﻿?---\r?\n)/, `$1name: ${name}\n`);
  else neu = `---\nname: ${name}\ndescription: \n---\n\n${text}`;
  fs.writeFileSync(datei, neu, "utf8");
}
