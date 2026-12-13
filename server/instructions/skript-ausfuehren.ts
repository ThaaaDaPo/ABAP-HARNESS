// Startet ein Skript aus dem Ordner scripts/ eines Skills – ohne Shell: Die App ruft den Interpreter
// direkt auf, die Argumente gehen einzeln mit (keine Verkettung mit && oder |, keine Umleitungen).
//   .js/.mjs → das Node, mit dem die App läuft (am Firmenrechner sicher vorhanden)
//   .ps1     → PowerShell mit -File; die Ausführungsrichtlinie der Firma gilt, die App umgeht sie nicht
// Was das Skript selbst tut (Dateien, Netz), lässt sich nicht abriegeln – deshalb die Regel des Werkzeugs
// (voreingestellt: Freigabe) und der Quelltext in der Freigabe-Karte.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const zeitlimitSekunden = 120;
/** So viel Ausgabe bekommt der Agent höchstens (je Kanal) */
const maxAusgabe = 40_000;

export interface SkriptLauf {
  /** Absoluter Pfad des Skripts */
  datei: string;
  argumente: string[];
  /** Arbeitsordner der Aufgabe – dort startet das Skript */
  arbeitsordner: string;
  /** Ordner des Skills – das Skript findet ihn in der Umgebungsvariable SKILL_ORDNER */
  skillOrdner: string;
  zeitlimitMs?: number;
}

export interface SkriptErgebnis {
  text: string;
  fehler: boolean;
}

function befehl(datei: string): { programm: string; argumente: string[] } {
  if (/\.ps1$/i.test(datei)) {
    const programm = process.platform === "win32" ? "powershell.exe" : "pwsh";
    return { programm, argumente: ["-NoProfile", "-NonInteractive", "-File", datei] };
  }
  return { programm: process.execPath, argumente: [datei] };
}

function gekuerzt(text: string): string {
  return text.length > maxAusgabe ? `${text.slice(0, maxAusgabe)}\n… (gekürzt, ${text.length} Zeichen)` : text;
}

export function fuehreSkriptAus(lauf: SkriptLauf): Promise<SkriptErgebnis> {
  const { programm, argumente } = befehl(lauf.datei);
  fs.mkdirSync(lauf.arbeitsordner, { recursive: true });
  const zeitlimit = lauf.zeitlimitMs ?? zeitlimitSekunden * 1000;

  return new Promise((fertig) => {
    let ausgabe = "";
    let fehlerAusgabe = "";
    let abgelaufen = false;
    const kind = spawn(programm, [...argumente, ...lauf.argumente], {
      cwd: lauf.arbeitsordner,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, SKILL_ORDNER: lauf.skillOrdner, ARBEITSORDNER: lauf.arbeitsordner },
    });
    const uhr = setTimeout(() => {
      abgelaufen = true;
      kind.kill();
    }, zeitlimit);
    kind.stdout.on("data", (stueck: Buffer) => {
      if (ausgabe.length <= maxAusgabe) ausgabe += stueck.toString("utf8");
    });
    kind.stderr.on("data", (stueck: Buffer) => {
      if (fehlerAusgabe.length <= maxAusgabe) fehlerAusgabe += stueck.toString("utf8");
    });
    kind.on("error", (fehler: NodeJS.ErrnoException) => {
      clearTimeout(uhr);
      const text =
        fehler.code === "ENOENT"
          ? `${path.basename(programm)} wurde auf diesem Rechner nicht gefunden – das Skript kann nicht laufen.`
          : `Das Skript ließ sich nicht starten: ${fehler.message}`;
      fertig({ text, fehler: true });
    });
    kind.on("close", (code) => {
      clearTimeout(uhr);
      const teile = [abgelaufen ? `Abgebrochen nach ${Math.round(zeitlimit / 1000)} Sekunden (Zeitlimit).` : `Exit-Code ${code}`];
      if (ausgabe.trim()) teile.push(`Ausgabe:\n${gekuerzt(ausgabe.trimEnd())}`);
      if (fehlerAusgabe.trim()) teile.push(`Fehlerausgabe:\n${gekuerzt(fehlerAusgabe.trimEnd())}`);
      if (!ausgabe.trim() && !fehlerAusgabe.trim()) teile.push("(keine Ausgabe)");
      fertig({ text: teile.join("\n\n"), fehler: abgelaufen || code !== 0 });
    });
  });
}
