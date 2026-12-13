// Dateien im Skill, Import/Export und das Werkzeug skript_ausfuehren. npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Ereignis } from "../../gemeinsam/typen.ts";
import { legeAgentAn, richteAgentenOrdnerEin } from "../agenten/agenten-ordner.ts";
import { oeffneDatenbank } from "../datenbank/datenbank.ts";
import { setzeRegel, standardTool } from "../agenten/tool-regeln.ts";
import { ToolGateway } from "../gateway/gateway.ts";
import { leseZip } from "../dateien/zip.ts";
import { alsName, exportiereSkill, importiere } from "./austausch.ts";
import { durchsuche, legeSkillAn, skillsFuerSitzung } from "./instructions-ordner.ts";
import { benenneSkillDateiUm, legeSkillDateiAb, listeDateien, liesSkillDatei, loescheSkillDatei, schreibeSkillText } from "./skill-dateien.ts";
import { erstelleSkriptWerkzeug, skriptServer, skriptTool } from "./skript-werkzeug.ts";

const neuerOrdner = () => fs.mkdtempSync(path.join(os.tmpdir(), "harness-skills-"));

test("Dateien im Skill: anlegen, lesen, umbenennen, löschen – nur im Skill-Ordner", () => {
  const ordner = neuerOrdner();
  const skill = path.join(ordner, legeSkillAn(ordner, "review"));
  schreibeSkillText(skill, "scripts/pruefe.mjs", "console.log('ok')");
  schreibeSkillText(skill, "references/regeln.md", "# Regeln");
  legeSkillDateiAb(skill, "assets/logo.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1]), false);
  fs.mkdirSync(path.join(skill, "leer"));
  assert.deepEqual(listeDateien(skill), ["assets/logo.png", "leer/", "references/regeln.md", "scripts/pruefe.mjs"]);
  assert.equal(liesSkillDatei(skill, "references/regeln.md").text, "# Regeln");
  assert.equal(liesSkillDatei(skill, "assets/logo.png").text, null, "Binärdateien nicht als Text");

  assert.equal(benenneSkillDateiUm(skill, "references/regeln.md", "references/clean-abap.md"), "references/clean-abap.md");
  assert.throws(() => legeSkillDateiAb(skill, "assets/logo.png", Buffer.from("x"), false), /gibt es schon/);
  loescheSkillDatei(skill, "leer");

  // Kein Ausbruch, die SKILL.md bleibt unangetastet
  assert.throws(() => schreibeSkillText(skill, "../draussen.md", "x"), /kein gültiger Pfad/);
  assert.throws(() => liesSkillDatei(skill, "/etc/passwd"), /nicht|kein/);
  assert.throws(() => loescheSkillDatei(skill, "SKILL.md"), /SKILL.md/);
  assert.throws(() => benenneSkillDateiUm(skill, "SKILL.md", "alt.md"), /SKILL.md/);
  assert.throws(() => schreibeSkillText(skill, "a:b.md", "x"), /kein gültiger Pfad/);

  // Die Übersicht kennt alle Dateien, auch in Unterordnern
  assert.deepEqual(durchsuche(ordner).skills[0].dateien, ["assets/logo.png", "references/clean-abap.md", "scripts/pruefe.mjs"]);
});

test("Export als ZIP und wieder Import – mit Konflikt und Ersetzen", () => {
  const quelle = neuerOrdner();
  const skill = path.join(quelle, legeSkillAn(quelle, "abap-review"));
  schreibeSkillText(skill, "scripts/pruefe.mjs", "console.log('ok')");
  schreibeSkillText(skill, "references/ä-regeln.md", "Umlaute");
  const { dateiname, daten } = exportiereSkill(quelle, "abap-review");
  assert.equal(dateiname, "abap-review.zip");
  assert.deepEqual(leseZip(daten).map((e) => e.name).sort(), ["abap-review/SKILL.md", "abap-review/references/ä-regeln.md", "abap-review/scripts/pruefe.mjs"]);

  const ziel = neuerOrdner();
  assert.deepEqual(importiere(ziel, [{ pfad: "abap-review.zip", daten }]), { art: "importiert", was: "skill", pfad: "abap-review" });
  assert.equal(fs.readFileSync(path.join(ziel, "abap-review", "references", "ä-regeln.md"), "utf8"), "Umlaute");
  assert.equal(importiere(ziel, [{ pfad: "abap-review.zip", daten }]).art, "konflikt");
  fs.writeFileSync(path.join(ziel, "abap-review", "alt.txt"), "weg");
  assert.equal(importiere(ziel, [{ pfad: "abap-review.zip", daten }], { ersetzen: true }).art, "importiert");
  assert.ok(!fs.existsSync(path.join(ziel, "abap-review", "alt.txt")), "Ersetzen ersetzt den ganzen Ordner");

  // Unter anderem Namen: Ordner und name: im Kopf passen dazu
  assert.deepEqual(importiere(ziel, [{ pfad: "abap-review.zip", daten }], { name: "review-kopie" }), { art: "importiert", was: "skill", pfad: "review-kopie" });
  assert.match(fs.readFileSync(path.join(ziel, "review-kopie", "SKILL.md"), "utf8"), /^---\nname: review-kopie\n/);
});

test("Import: Ordner gewählt, Instruction als .md, Unsinn abgelehnt", () => {
  const ziel = neuerOrdner();
  const ordnerDateien = [
    { pfad: "Mein Skill/SKILL.md", daten: Buffer.from("---\nname: mein-skill\ndescription: x\n---\n") },
    { pfad: "Mein Skill/scripts/a.ps1", daten: Buffer.from("Write-Output 1") },
    { pfad: "Mein Skill/.DS_Store", daten: Buffer.from("müll") },
  ];
  assert.deepEqual(importiere(ziel, ordnerDateien), { art: "importiert", was: "skill", pfad: "mein-skill" });
  assert.deepEqual(listeDateien(path.join(ziel, "mein-skill")), ["scripts/a.ps1"]);

  assert.deepEqual(importiere(ziel, [{ pfad: "ABAP Regeln.md", daten: Buffer.from("# Regeln") }]), { art: "importiert", was: "instruction", pfad: "abap-regeln.instructions.md" });
  assert.deepEqual(importiere(ziel, [{ pfad: "x.instructions.md", daten: Buffer.from("") }]), { art: "importiert", was: "instruction", pfad: "x.instructions.md" });
  assert.equal(importiere(ziel, [{ pfad: "x.instructions.md", daten: Buffer.from("") }]).art, "konflikt");
  assert.throws(() => importiere(ziel, [{ pfad: "bild.png", daten: Buffer.from("x") }]), /\.md-Datei/);
  assert.throws(() => importiere(ziel, [{ pfad: "a/x.txt", daten: Buffer.from("") }, { pfad: "a/y.txt", daten: Buffer.from("") }]), /keine SKILL.md/);
  // Zip-Ausbruch: ../ im Archiv landet nicht außerhalb
  assert.throws(() => importiere(ziel, [{ pfad: "s/SKILL.md", daten: Buffer.from("") }, { pfad: "s/../../raus.txt", daten: Buffer.from("") }]), /kein gültiger Pfad/);
  assert.equal(alsName("Größe Prüfung!"), "groesse-pruefung");
});

function gatewayAufbauen(regel?: "erlauben" | "verbieten") {
  const ordner = neuerOrdner();
  const db = oeffneDatenbank(ordner);
  db.prepare(`INSERT INTO aufgaben (id, titel, status, erstellt_am) VALUES ('a1', 'Test', 'bereit', '')`).run();
  richteAgentenOrdnerEin(path.join(ordner, "agents"));
  const daten = { beschreibung: "", auftrag: "", modellWahl: { modell: "", denkaufwand: "", kontext: "standard" as const }, instructions: [], skills: ["review"], workflows: [], beauftragt: [], maxAuftraege: 12, projektTools: [], mcpServer: [] };
  legeAgentAn({ ...daten, name: "Standard" }, "standard");
  if (regel) setzeRegel("standard", skriptServer, standardTool, regel);
  const gemeldet: Ereignis[] = [];
  const gateway = new ToolGateway({ db, agentId: "standard", aufgabeId: "a1", melde: (e) => gemeldet.push(e), warteAufNutzer: async () => ({ art: "freigegeben" }) });
  const instructions = path.join(ordner, "instructions");
  fs.mkdirSync(instructions);
  const skill = path.join(instructions, legeSkillAn(instructions, "review"));
  return { db, gateway, gemeldet, instructions, skill, arbeitsordner: path.join(ordner, "aufgabe") };
}

test("skript_ausfuehren: nur mit Skripten, Regel wie bei Tools, voreingestellt Freigabe", async () => {
  const { gateway, gemeldet, instructions, skill, arbeitsordner, db } = gatewayAufbauen();
  const ohne = skillsFuerSitzung(instructions, ["review"]).zugeordnet;
  assert.deepEqual(erstelleSkriptWerkzeug({ skills: ohne, gateway, arbeitsordner }), [], "ohne Skripte kein Werkzeug");

  schreibeSkillText(
    skill,
    "scripts/zaehle.mjs",
    "import fs from 'node:fs';\nconsole.log(process.argv.slice(2).join('+'), fs.realpathSync(process.cwd()) === fs.realpathSync(process.env.ARBEITSORDNER), !!process.env.SKILL_ORDNER)",
  );
  const skills = skillsFuerSitzung(instructions, ["review"]).zugeordnet;
  assert.deepEqual(skills.map((s) => [s.name, s.ordner]), [["review", skill]]);
  const [werkzeug] = erstelleSkriptWerkzeug({ skills, gateway, arbeitsordner });
  assert.equal(werkzeug.name, skriptTool);
  assert.match(werkzeug.beschreibung, /review: scripts\/zaehle\.mjs/);

  const ergebnis = await werkzeug.fuehreAus({ skill: "review", skript: "scripts/zaehle.mjs", argumente: ["1", "2"] });
  assert.match(ergebnis, /^Exit-Code 0/);
  assert.match(ergebnis, /1\+2 true true/);
  // Freigabe: Der Vorschlag mit Quelltext liegt im Postfach und hat das Ergebnis bekommen
  assert.equal(gemeldet[0]?.art, "postfach");
  const eintrag = db.prepare(`SELECT art, server, tool, argumente, ergebnis, status FROM postfach`).get() as any;
  assert.equal(eintrag.server, "skills");
  assert.equal(JSON.parse(eintrag.argumente).quelltext.includes("console.log"), true);
  assert.equal(eintrag.status, "freigegeben");

  assert.match(await werkzeug.fuehreAus({ skill: "review", skript: "../SKILL.md" }), /kein Skript/);
  assert.match(await werkzeug.fuehreAus({ skill: "anderer", skript: "scripts/zaehle.mjs" }), /hast du nicht/);
});

test("skript_ausfuehren: verboten heißt kein Werkzeug, Fehler im Skript kommen als Ergebnis", async () => {
  const verboten = gatewayAufbauen("verbieten");
  schreibeSkillText(verboten.skill, "scripts/a.mjs", "");
  assert.deepEqual(erstelleSkriptWerkzeug({ skills: skillsFuerSitzung(verboten.instructions, ["review"]).zugeordnet, gateway: verboten.gateway, arbeitsordner: verboten.arbeitsordner }), []);

  const erlaubt = gatewayAufbauen("erlauben");
  schreibeSkillText(erlaubt.skill, "scripts/kaputt.js", "console.error('schief'); process.exit(3)");
  const [werkzeug] = erstelleSkriptWerkzeug({ skills: skillsFuerSitzung(erlaubt.instructions, ["review"]).zugeordnet, gateway: erlaubt.gateway, arbeitsordner: erlaubt.arbeitsordner });
  const ergebnis = await werkzeug.fuehreAus({ skill: "review", skript: "scripts/kaputt.js" });
  assert.match(ergebnis, /Exit-Code 3/);
  assert.match(ergebnis, /Fehlerausgabe:\nschief/);
  assert.equal(erlaubt.gemeldet.length, 0, "erlaubt: ohne Freigabe");
});
