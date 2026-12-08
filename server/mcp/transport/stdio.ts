// MCP über stdio: Der Server ist ein Prozess, Nachrichten sind JSON-Zeilen auf stdin/stdout.
import { spawn, type ChildProcess } from "node:child_process";
import readline from "node:readline";
import type { StartAngaben, Transport, TransportEmpfaenger } from "./transport.ts";

/** Fügt ein Argument für cmd.exe zusammen; Leerzeichen brauchen Anführungszeichen. */
function fuerCmd(teil: string): string {
  return /[\s"&|<>^]/.test(teil) ? `"${teil.replace(/"/g, '\\"')}"` : teil;
}

/**
 * Startet den Prozess. Unter Windows über cmd.exe, weil Befehle wie `npx` dort .cmd-Dateien
 * sind und Node die ohne Shell nicht startet.
 */
function starteProzess(angaben: Extract<StartAngaben, { art: "stdio" }>): ChildProcess {
  const optionen = {
    cwd: angaben.arbeitsordner,
    // Die eigene Umgebung mitgeben, sonst fehlt z. B. PATH
    env: { ...process.env, ...angaben.umgebung },
    stdio: ["pipe", "pipe", "pipe"] as ["pipe", "pipe", "pipe"],
    windowsHide: true,
  };
  if (process.platform === "win32") {
    const zeile = [angaben.befehl, ...angaben.argumente].map(fuerCmd).join(" ");
    return spawn(zeile, { ...optionen, shell: true });
  }
  return spawn(angaben.befehl, angaben.argumente, optionen);
}

export class StdioTransport implements Transport {
  private prozess: ChildProcess;
  /** Die letzten Zeilen der Fehlerausgabe des Servers – für verständliche Fehlermeldungen. */
  private fehlerAusgabe: string[] = [];

  constructor(angaben: Extract<StartAngaben, { art: "stdio" }>, empfaenger: TransportEmpfaenger) {
    this.prozess = starteProzess(angaben);
    readline.createInterface({ input: this.prozess.stdout! }).on("line", (zeile) => {
      try {
        empfaenger.nachricht(JSON.parse(zeile));
      } catch {
        // Manche Server schreiben Protokollzeilen auf stdout – ignorieren
      }
    });
    readline.createInterface({ input: this.prozess.stderr! }).on("line", (zeile) => {
      this.fehlerAusgabe.push(zeile);
      if (this.fehlerAusgabe.length > 5) this.fehlerAusgabe.shift();
    });
    this.prozess.on("error", (fehler) => empfaenger.beendet(new Error(`Server startet nicht: ${fehler.message}`)));
    this.prozess.on("exit", (code) => {
      const ausgabe = this.fehlerAusgabe.join(" | ");
      empfaenger.beendet(new Error(`Server wurde beendet (Code ${code})${ausgabe ? `: ${ausgabe}` : ""}`));
    });
  }

  async sende(nachricht: object): Promise<void> {
    this.prozess.stdin?.write(JSON.stringify(nachricht) + "\n");
  }

  schliesse(): void {
    // Erst die Eingabe schließen – ordentliche Server beenden sich dann selbst.
    this.prozess.stdin?.end();
    setTimeout(() => this.prozess.kill(), 1000).unref();
  }
}
