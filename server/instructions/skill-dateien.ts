// Die Dateien in einem Skill-Ordner neben der SKILL.md: scripts/, references/, assets/ und was sonst darin
// liegt. Die Seite Instructions & Skills legt sie an, lädt hoch, bearbeitet Text, benennt um und löscht.
// Alles bleibt im Ordner des Skills – kein Pfad kommt dort heraus. Die SKILL.md selbst läuft weiter über
// liesDatei/schreibeDatei (instructions-ordner.ts); löschen oder umbenennen lässt sie sich hier nicht.
import fs from "node:fs";
import path from "node:path";
import { Fehler } from "../fehler.ts";

export const skillDatei = "SKILL.md";
const maxTiefe = 6;
const maxEintraege = 1000;
/** Größer wird nicht als Text geöffnet (die Datei lässt sich trotzdem herunterladen) */
const maxTextBytes = 2 * 1024 * 1024;
export const maxHochladenBytes = 25 * 1024 * 1024;
const uebersprungen = new Set([".git", "node_modules", ".DS_Store", "Thumbs.db"]);

/** Alle Dateien im Skill (relativ, mit /), ohne die SKILL.md; leere Ordner mit / am Ende */
export function listeDateien(skillOrdner: string): string[] {
  const ergebnis: string[] = [];
  function besuche(verzeichnis: string, tiefe: number) {
    const eintraege = fs.readdirSync(verzeichnis, { withFileTypes: true }).filter((e) => !uebersprungen.has(e.name));
    const relativ = path.relative(skillOrdner, verzeichnis).split(path.sep).join("/");
    if (eintraege.length === 0 && relativ) ergebnis.push(`${relativ}/`);
    for (const e of eintraege) {
      if (ergebnis.length >= maxEintraege) return;
      const voll = path.join(verzeichnis, e.name);
      const name = relativ ? `${relativ}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (tiefe < maxTiefe) besuche(voll, tiefe + 1);
      } else if (e.isFile() && name !== skillDatei) {
        ergebnis.push(name);
      }
    }
  }
  besuche(skillOrdner, 0);
  return ergebnis.sort((a, b) => a.localeCompare(b));
}

/**
 * Der absolute Pfad einer Datei im Skill. Erlaubt sind Unterordner; nicht erlaubt sind Ausbrüche (..),
 * absolute Pfade und Zeichen, die Windows nicht mag.
 */
export function pfadImSkill(skillOrdner: string, datei: string): string {
  const sauber = datei.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!sauber) throw new Fehler(400, "Der Dateiname fehlt.");
  if (sauber.split("/").some((teil) => teil === "" || teil === "." || teil === ".." || /[<>:"|?*\u0000-\u001f]/.test(teil))) {
    throw new Fehler(400, `„${datei}“ ist kein gültiger Pfad im Skill (keine .., keine Zeichen wie < > : " | ? *).`);
  }
  const absolut = path.resolve(skillOrdner, sauber);
  const rel = path.relative(skillOrdner, absolut);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw new Fehler(400, "Der Pfad liegt nicht im Skill-Ordner.");
  return absolut;
}

function istSkillDatei(skillOrdner: string, absolut: string): boolean {
  return path.relative(skillOrdner, absolut).toLowerCase() === skillDatei.toLowerCase();
}

/** Sieht der Inhalt nach Text aus? (UTF-8 ohne Nullbytes) */
export function istText(daten: Buffer): boolean {
  if (daten.includes(0)) return false;
  return !daten.toString("utf8").includes("�");
}

export interface SkillDateiInhalt {
  datei: string;
  groesse: number;
  /** Null bei Binärdateien (Bilder, Archive …) oder sehr großen Dateien */
  text: string | null;
}

export function liesSkillDatei(skillOrdner: string, datei: string): SkillDateiInhalt {
  const absolut = pfadImSkill(skillOrdner, datei);
  if (!fs.existsSync(absolut) || !fs.statSync(absolut).isFile()) throw new Fehler(404, `${datei} gibt es im Skill nicht (mehr).`);
  const groesse = fs.statSync(absolut).size;
  if (groesse > maxTextBytes) return { datei, groesse, text: null };
  const daten = fs.readFileSync(absolut);
  return { datei, groesse, text: istText(daten) ? daten.toString("utf8") : null };
}

/** Legt eine Textdatei an oder speichert sie. Windows-Zeilenenden einer vorhandenen Datei bleiben. */
export function schreibeSkillText(skillOrdner: string, datei: string, inhalt: string, nurNeu = false): void {
  const absolut = pfadImSkill(skillOrdner, datei);
  if (istSkillDatei(skillOrdner, absolut)) throw new Fehler(400, "Die SKILL.md wird oben im Editor bearbeitet.");
  const vorhanden = fs.existsSync(absolut);
  if (vorhanden && nurNeu) throw new Fehler(409, `${datei} gibt es schon.`);
  if (vorhanden && fs.statSync(absolut).isDirectory()) throw new Fehler(409, `${datei} ist ein Ordner.`);
  const vorher = vorhanden ? fs.readFileSync(absolut, "utf8") : "";
  const text = vorher.includes("\r\n") ? inhalt.replace(/\r?\n/g, "\r\n") : inhalt;
  fs.mkdirSync(path.dirname(absolut), { recursive: true });
  fs.writeFileSync(absolut, text, "utf8");
}

/** Hochgeladene Datei ablegen. Ersetzt eine vorhandene nur mit `ersetzen`. */
export function legeSkillDateiAb(skillOrdner: string, datei: string, daten: Buffer, ersetzen: boolean): void {
  const absolut = pfadImSkill(skillOrdner, datei);
  if (istSkillDatei(skillOrdner, absolut)) throw new Fehler(400, "Die SKILL.md lässt sich hier nicht ersetzen – bitte im Editor bearbeiten oder den Skill importieren.");
  if (daten.length > maxHochladenBytes) throw new Fehler(413, `${datei} ist größer als ${maxHochladenBytes / 1024 / 1024} MB.`);
  if (fs.existsSync(absolut) && !ersetzen) throw new Fehler(409, `${datei} gibt es schon.`);
  fs.mkdirSync(path.dirname(absolut), { recursive: true });
  fs.writeFileSync(absolut, daten);
}

export function legeSkillOrdnerAn(skillOrdner: string, ordner: string): void {
  const absolut = pfadImSkill(skillOrdner, ordner);
  if (fs.existsSync(absolut)) throw new Fehler(409, `${ordner} gibt es schon.`);
  fs.mkdirSync(absolut, { recursive: true });
}

/** Umbenennen oder verschieben, auch Ordner. Liefert den neuen Pfad. */
export function benenneSkillDateiUm(skillOrdner: string, alt: string, neu: string): string {
  const von = pfadImSkill(skillOrdner, alt);
  const nach = pfadImSkill(skillOrdner, neu);
  if (istSkillDatei(skillOrdner, von) || istSkillDatei(skillOrdner, nach)) throw new Fehler(400, "Die SKILL.md behält ihren Namen.");
  if (!fs.existsSync(von)) throw new Fehler(404, `${alt} gibt es im Skill nicht (mehr).`);
  if (fs.existsSync(nach)) throw new Fehler(409, `${neu} gibt es schon.`);
  if (path.relative(von, nach) && !path.relative(von, nach).startsWith("..")) throw new Fehler(400, "Ein Ordner lässt sich nicht in sich selbst verschieben.");
  fs.mkdirSync(path.dirname(nach), { recursive: true });
  fs.renameSync(von, nach);
  return path.relative(skillOrdner, nach).split(path.sep).join("/");
}

/** Löscht eine Datei oder einen Ordner samt Inhalt – nie die SKILL.md */
export function loescheSkillDatei(skillOrdner: string, datei: string): void {
  const absolut = pfadImSkill(skillOrdner, datei);
  if (istSkillDatei(skillOrdner, absolut)) throw new Fehler(400, "Die SKILL.md lässt sich nicht einzeln löschen – dafür den ganzen Skill löschen.");
  if (!fs.existsSync(absolut)) throw new Fehler(404, `${datei} gibt es im Skill nicht (mehr).`);
  fs.rmSync(absolut, { recursive: true });
}
