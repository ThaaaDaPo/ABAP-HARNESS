// Der Ordner mit Instructions und Skills (E-30, E-58). Die Dateien darin bleiben die Wahrheit:
// Die App liest sie bei Bedarf neu, legt an und speichert – eine Kopie in der Datenbank gibt es nicht.
//
// - Instructions: Dateien *.instructions.md (auch in Unterordnern). Zugeordnete Instructions werden
//   an den Auftrag des Agenten gehängt.
// - Skills: Ordner mit einer SKILL.md. Copilot lädt sie selbst (skillDirectories); was dem Agenten
//   nicht zugeordnet ist, wird abgeschaltet (disabledSkills).
import fs from "node:fs";
import path from "node:path";
import { leseFrontmatter } from "../../gemeinsam/markdown/kopf.ts";
import { Fehler } from "../fehler.ts";
import { listeDateien, skillDatei } from "./skill-dateien.ts";

export const instructionEndung = ".instructions.md";
/** Tiefer wird nicht gesucht – ein falsch eingetragener Ordner (z. B. C:\) soll nicht ewig dauern. */
const maxTiefe = 6;
const uebersprungen = new Set(["node_modules", ".git"]);

export interface GefundeneInstruction {
  pfad: string;
  beschreibung: string;
  applyTo: string;
}

export interface GefundenerSkill {
  pfad: string;
  name: string;
  beschreibung: string;
  dateien: string[];
}

/** Pfad relativ zum Ordner, immer mit / – so ist er unter Windows und macOS gleich. */
function relativ(ordner: string, absolut: string): string {
  return path.relative(ordner, absolut).split(path.sep).join("/");
}

/** Liest den Ordner. Wirft einen verständlichen Fehler, wenn es ihn nicht gibt. */
export function durchsuche(ordner: string): { instructions: GefundeneInstruction[]; skills: GefundenerSkill[] } {
  if (!fs.existsSync(ordner)) throw new Fehler(404, `Der Instructions-Ordner ${ordner} existiert nicht.`);
  const instructions: GefundeneInstruction[] = [];
  const skills: GefundenerSkill[] = [];

  function besuche(verzeichnis: string, tiefe: number) {
    let eintraege: fs.Dirent[];
    try {
      eintraege = fs.readdirSync(verzeichnis, { withFileTypes: true });
    } catch (fehler) {
      // Ein nicht lesbarer Unterordner soll nicht die ganze Liste verhindern.
      if (tiefe === 0) throw new Fehler(500, `Der Instructions-Ordner ist nicht lesbar: ${(fehler as Error).message}`);
      return;
    }
    // Ein Ordner mit SKILL.md ist ein Skill; darin wird nicht weiter gesucht.
    if (tiefe > 0 && eintraege.some((e) => e.isFile() && e.name === skillDatei)) {
      const { kopf } = leseFrontmatter(fs.readFileSync(path.join(verzeichnis, skillDatei), "utf8"));
      skills.push({
        pfad: relativ(ordner, verzeichnis),
        name: kopf.name || path.basename(verzeichnis),
        beschreibung: kopf.description ?? "",
        dateien: listeDateien(verzeichnis),
      });
      return;
    }
    for (const eintrag of eintraege) {
      const voll = path.join(verzeichnis, eintrag.name);
      if (eintrag.isDirectory() && tiefe < maxTiefe && !uebersprungen.has(eintrag.name)) besuche(voll, tiefe + 1);
      else if (eintrag.isFile() && eintrag.name.endsWith(instructionEndung)) {
        const { kopf } = leseFrontmatter(fs.readFileSync(voll, "utf8"));
        instructions.push({ pfad: relativ(ordner, voll), beschreibung: kopf.description ?? "", applyTo: kopf.applyTo ?? "" });
      }
    }
  }

  besuche(ordner, 0);
  instructions.sort((a, b) => a.pfad.localeCompare(b.pfad));
  skills.sort((a, b) => a.pfad.localeCompare(b.pfad));
  return { instructions, skills };
}

/**
 * Macht aus dem Pfad, den die Oberfläche schickt, einen absoluten Pfad – aber nur für Dateien, die die
 * App bearbeiten darf: *.instructions.md oder SKILL.md, und nur innerhalb des Ordners.
 */
function dateiPfad(ordner: string, pfad: string): string {
  const absolut = path.resolve(ordner, pfad);
  const rel = path.relative(ordner, absolut);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw new Fehler(400, "Der Pfad liegt nicht im Instructions-Ordner.");
  const name = path.basename(absolut);
  if (!name.endsWith(instructionEndung) && name !== skillDatei) {
    throw new Fehler(400, `Bearbeiten lassen sich nur *${instructionEndung} und ${skillDatei}.`);
  }
  return absolut;
}

export function liesDatei(ordner: string, pfad: string): string {
  const absolut = dateiPfad(ordner, pfad);
  if (!fs.existsSync(absolut)) throw new Fehler(404, `${pfad} gibt es nicht (mehr).`);
  return fs.readFileSync(absolut, "utf8");
}

/** Speichert nur Dateien, die es schon gibt (neue entstehen über legeInstructionAn / legeSkillAn). */
export function schreibeDatei(ordner: string, pfad: string, inhalt: string): void {
  const absolut = dateiPfad(ordner, pfad);
  if (!fs.existsSync(absolut)) throw new Fehler(404, `${pfad} gibt es nicht (mehr).`);
  // Zeilenenden so lassen, wie sie waren: Der Browser liefert immer \n, Windows-Dateien haben oft \r\n.
  const vorher = fs.readFileSync(absolut, "utf8");
  const text = vorher.includes("\r\n") ? inhalt.replace(/\r?\n/g, "\r\n") : inhalt;
  fs.writeFileSync(absolut, text, "utf8");
}

export const namensMuster = /^[a-z0-9][a-z0-9_-]{0,59}$/;
export const namensRegel = "Der Name darf nur Kleinbuchstaben, Ziffern, - und _ enthalten, z. B. abap-klassen.";

/** Legt <name>.instructions.md oben im Ordner an und gibt den Pfad zurück. */
export function legeInstructionAn(ordner: string, name: string): string {
  if (!namensMuster.test(name)) throw new Fehler(400, namensRegel);
  const pfad = `${name}${instructionEndung}`;
  const absolut = path.join(ordner, pfad);
  if (fs.existsSync(absolut)) throw new Fehler(409, `${pfad} gibt es schon.`);
  fs.writeFileSync(absolut, `---\ndescription: \napplyTo: "**"\n---\n\n# ${name}\n\n`, "utf8");
  return pfad;
}

/** Legt den Ordner <name> mit einer SKILL.md an und gibt den Pfad des Ordners zurück. */
export function legeSkillAn(ordner: string, name: string): string {
  if (!namensMuster.test(name)) throw new Fehler(400, namensRegel);
  const absolut = path.join(ordner, name);
  if (fs.existsSync(absolut)) throw new Fehler(409, `Den Ordner ${name} gibt es schon.`);
  fs.mkdirSync(absolut);
  fs.writeFileSync(
    path.join(absolut, skillDatei),
    // Mit den zwei wichtigsten Abschnitten – der Editor bietet weitere als Bausteine an
    `---\nname: ${name}\ndescription: Was der Skill tut und wann der Agent ihn benutzen soll\n---\n\n# ${name}\n\n## Wann verwenden\n\n- \n\n## Workflow\n\n1. \n`,
    "utf8",
  );
  return name;
}

/**
 * Der Ordner eines Skills (Pfad wie in der Übersicht, z. B. "skills/review"): nur innerhalb des
 * Instructions-Ordners und nur, wenn darin eine SKILL.md liegt – so löscht die App nie einen beliebigen Ordner.
 */
export function skillOrdner(ordner: string, pfad: string): string {
  const absolut = path.resolve(ordner, pfad);
  const rel = path.relative(ordner, absolut);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw new Fehler(400, "Der Pfad liegt nicht im Instructions-Ordner.");
  if (!fs.existsSync(path.join(absolut, skillDatei))) throw new Fehler(404, `Im Ordner ${pfad} gibt es keine ${skillDatei}.`);
  return absolut;
}

/** Löscht eine *.instructions.md. */
export function loescheInstruction(ordner: string, pfad: string): void {
  const absolut = dateiPfad(ordner, pfad);
  if (!absolut.endsWith(instructionEndung)) throw new Fehler(400, `Nur *${instructionEndung} lässt sich als Instruction löschen.`);
  if (!fs.existsSync(absolut)) throw new Fehler(404, `${pfad} gibt es nicht (mehr).`);
  fs.rmSync(absolut);
}

/** Löscht den ganzen Skill-Ordner samt seiner weiteren Dateien. */
export function loescheSkill(ordner: string, pfad: string): void {
  fs.rmSync(skillOrdner(ordner, pfad), { recursive: true });
}

/**
 * Benennt eine Instruction um – im selben Unterordner. Liefert den neuen Pfad (relativ, mit /).
 */
export function benenneInstructionUm(ordner: string, pfad: string, neuerName: string): string {
  if (!namensMuster.test(neuerName)) throw new Fehler(400, namensRegel);
  const absolut = dateiPfad(ordner, pfad);
  if (!absolut.endsWith(instructionEndung) || !fs.existsSync(absolut)) throw new Fehler(404, `${pfad} gibt es nicht (mehr).`);
  const ziel = path.join(path.dirname(absolut), `${neuerName}${instructionEndung}`);
  if (ziel === absolut) return pfad;
  if (fs.existsSync(ziel)) throw new Fehler(409, `${neuerName}${instructionEndung} gibt es dort schon.`);
  fs.renameSync(absolut, ziel);
  return relativ(ordner, ziel);
}

/**
 * Benennt einen Skill um: Ordnername und – falls vorhanden – `name:` im Kopf der SKILL.md, denn unter
 * diesem Namen kennt Copilot den Skill (disabledSkills). Liefert den neuen Pfad des Ordners.
 */
export function benenneSkillUm(ordner: string, pfad: string, neuerName: string): string {
  if (!namensMuster.test(neuerName)) throw new Fehler(400, namensRegel);
  const absolut = skillOrdner(ordner, pfad);
  const ziel = path.join(path.dirname(absolut), neuerName);
  if (ziel !== absolut && fs.existsSync(ziel)) throw new Fehler(409, `Den Ordner ${neuerName} gibt es dort schon.`);
  if (ziel !== absolut) fs.renameSync(absolut, ziel);
  const datei = path.join(ziel, skillDatei);
  const text = fs.readFileSync(datei, "utf8");
  // Nur die name-Zeile im Kopf ersetzen; alles andere bleibt Zeichen für Zeichen, wie es war.
  const neu = text.replace(/^(\uFEFF?---\r?\n[\s\S]*?^name[ \t]*:)[^\r\n]*/m, `$1 ${neuerName}`);
  if (neu !== text) fs.writeFileSync(datei, neu, "utf8");
  return relativ(ordner, ziel);
}

/**
 * Die zugeordneten Instructions als Text für den Auftrag. Fehlt eine Datei inzwischen, wird sie
 * übergangen (die Agenten-Seite zeigt das an).
 */
export function instructionsText(ordner: string, pfade: string[]): string {
  const teile: string[] = [];
  for (const pfad of pfade) {
    try {
      const { inhalt } = leseFrontmatter(liesDatei(ordner, pfad));
      teile.push(`## ${pfad}\n\n${inhalt.trim()}`);
    } catch {
      // Datei fehlt oder ist nicht lesbar – übergehen
    }
  }
  if (teile.length === 0) return "";
  return `# Instructions\n\nDiese Anweisungen gelten zusätzlich zu deinem Auftrag.\n\n${teile.join("\n\n")}`;
}

/** Ein Skill, den ein Agent benutzen darf: Name (so kennt Copilot ihn) und absoluter Ordner */
export interface ZugeordneterSkill {
  name: string;
  ordner: string;
  dateien: string[];
}

export interface SkillsDerSitzung {
  /** Die Ordner, in denen Skills liegen (je der Ordner über einem Skill-Ordner) – für Copilot */
  ordner: string[];
  /** Namen der Skills, die dieser Agent nicht benutzen soll */
  abgeschaltet: string[];
  /** Die Skills des Agenten: Ihre Ordner darf er lesen, ihre Skripte mit skript_ausfuehren starten */
  zugeordnet: ZugeordneterSkill[];
}

/** Was eine Sitzung über Skills wissen muss */
export function skillsFuerSitzung(ordner: string, zugeordnet: string[]): SkillsDerSitzung {
  let skills: GefundenerSkill[];
  try {
    skills = durchsuche(ordner).skills;
  } catch {
    return { ordner: [], abgeschaltet: [], zugeordnet: [] };
  }
  const oberordner = new Set(skills.map((s) => path.dirname(path.resolve(ordner, s.pfad))));
  return {
    ordner: [...oberordner],
    abgeschaltet: skills.filter((s) => !zugeordnet.includes(s.pfad)).map((s) => s.name),
    zugeordnet: skills
      .filter((s) => zugeordnet.includes(s.pfad))
      .map((s) => ({ name: s.name, ordner: path.resolve(ordner, s.pfad), dateien: s.dateien })),
  };
}
