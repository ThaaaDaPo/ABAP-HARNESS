// Brücke zu outlook.ps1: ein PowerShell-Prozess, der Outlook über COM steuert. COM direkt aus Node bräuchte
// ein natives Paket (winax), das am Firmenrechner über Nexus gebaut werden müsste – PowerShell ist unter
// Windows immer da und kann COM von Haus aus.
//
// Der Prozess bleibt offen (Start und Verbindung zu Outlook kosten jeweils ein, zwei Sekunden). Aufträge und
// Antworten laufen über eine Named Pipe, je Zeile JSON in Base64 – so stören weder Codepage noch Umlaute.
// Nicht über stdin: Windows PowerShell liest bei -Command eine umgeleitete Standardeingabe selbst mit (als
// $input) und würde dem Skript Zeilen wegnehmen. PowerShell arbeitet einen Auftrag nach dem anderen ab; die
// Ids ordnen die Antworten zu.
//
// Gestartet wird das Skript über -Command, das den Text der Datei liest und als ScriptBlock ausführt, nicht
// über -File: Kommt die App als ZIP aus dem Internet, trägt die Datei die Herkunft „Internet“, und eine
// Ausführungsrichtlinie RemoteSigned würde -File verweigern. -EncodedCommand ginge auch, wird aber von
// Virenscannern gern als verdächtig gemeldet.
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

export const skriptPfad = path.join(path.dirname(fileURLToPath(import.meta.url)), "outlook.ps1");

/** Wie lange ein Auftrag höchstens dauern darf (mit Start). Länger hängt Outlook meist an einer Sicherheitsabfrage. */
const zeitlimitMs = 120_000;

export interface Startbefehl {
  befehl: string;
  argumente: string[];
}

/** Baut den Startbefehl für die Adresse der Pipe, über die der Prozess sich melden soll. */
export type Starter = (rohr: string) => Startbefehl;

/** Einfache Anführungszeichen verdoppeln (PowerShell-Schreibweise in '…') */
const inPowerShell = (text: string) => `'${text.replace(/'/g, "''")}'`;

/** Windows PowerShell 5.1, mit vollem Pfad (PATH kann am Firmenrechner verbogen sein) */
export function powershellBefehl(skript = skriptPfad): Starter {
  const systemOrdner = process.env.SystemRoot ?? "C:\\Windows";
  const vollerPfad = path.join(systemOrdner, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const befehl = fs.existsSync(vollerPfad) ? vollerPfad : "powershell.exe";
  return (rohr) => ({
    befehl,
    argumente: [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `$ErrorActionPreference='Stop'; & ([ScriptBlock]::Create([IO.File]::ReadAllText(${inPowerShell(skript)}, [Text.Encoding]::UTF8))) ${inPowerShell(rohr)}`,
    ],
  });
}

/** Unter Windows eine Named Pipe, sonst (Tests) ein Unix-Socket – beides nur auf diesem Rechner erreichbar */
function neueRohrAdresse(): string {
  const name = `abap-harness-outlook-${process.pid}-${randomBytes(6).toString("hex")}`;
  return process.platform === "win32" ? `\\\\.\\pipe\\${name}` : path.join(os.tmpdir(), `${name}.sock`);
}

interface Offen {
  erfuellen: (wert: unknown) => void;
  ablehnen: (fehler: Error) => void;
  aktion: string;
  zeitgeber: NodeJS.Timeout;
}

/** Ein gestarteter PowerShell-Prozess mit seiner Pipe */
interface Lauf {
  prozess: ChildProcess;
  server: net.Server;
  /** Erfüllt, sobald sich das Skript über die Pipe gemeldet hat */
  verbindung: Promise<net.Socket>;
  /** Die letzten Zeilen der Fehlerausgabe – erklären, warum der Prozess nicht lief */
  fehlerAusgabe: string[];
}

export class PowerShellBruecke {
  private starter: Starter;
  private limitMs: number;
  private lauf: Lauf | null = null;
  private offen = new Map<number, Offen>();
  private naechsteId = 1;

  constructor(starter: Starter = powershellBefehl(), limitMs = zeitlimitMs) {
    this.starter = starter;
    this.limitMs = limitMs;
  }

  rufe<T>(aktion: string, parameter: object = {}): Promise<T> {
    const lauf = this.lauf ?? this.starte();
    const id = this.naechsteId++;
    return new Promise<T>((erfuellen, ablehnen) => {
      const zeitgeber = setTimeout(() => {
        // Ein hängender Aufruf blockiert alle folgenden: Prozess beenden, der nächste Auftrag startet neu.
        this.brichAb(
          lauf,
          `Outlook hat auf „${aktion}“ nach ${this.limitMs / 1000} Sekunden nicht geantwortet – vielleicht wartet in Outlook ` +
            `eine Sicherheitsabfrage oder ein Dialog. Ob der Schritt ausgeführt wurde, ist unklar: erst nachsehen ` +
            `(z. B. in „Gesendete Elemente“ oder im Kalender), dann ggf. wiederholen.`,
        );
      }, this.limitMs);
      this.offen.set(id, { erfuellen: erfuellen as (wert: unknown) => void, ablehnen, aktion, zeitgeber });
      const zeile = Buffer.from(JSON.stringify({ id, aktion, parameter }), "utf8").toString("base64");
      lauf.verbindung.then(
        (socket) => socket.write(zeile + "\n"),
        () => {}, // Der Grund kommt über brichAb an alle offenen Aufträge
      );
    });
  }

  async beenden(): Promise<void> {
    const lauf = this.lauf;
    this.lauf = null;
    if (!lauf) return;
    // Pipe schließen: Das Skript beendet seine Schleife und gibt Outlook frei.
    lauf.verbindung.then((socket) => socket.end(), () => {});
    lauf.server.close();
    if (lauf.prozess.exitCode !== null || lauf.prozess.signalCode !== null) return;
    await new Promise<void>((fertig) => {
      const notfalls = setTimeout(() => {
        lauf.prozess.kill();
        fertig();
      }, 3000);
      lauf.prozess.once("exit", () => {
        clearTimeout(notfalls);
        fertig();
      });
    });
  }

  private starte(): Lauf {
    const adresse = neueRohrAdresse();
    const server = net.createServer();
    const { befehl, argumente } = this.starter(adresse);
    // stdin zu (siehe oben), stdout wird nicht gebraucht, stderr erklärt Fehler
    const prozess = spawn(befehl, argumente, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    const verbindung = new Promise<net.Socket>((verbunden, gescheitert) => {
      server.once("connection", (socket) => {
        // Nur der eigene Prozess: weitere Verbindungen nimmt die Pipe nicht mehr an
        server.close();
        verbunden(socket);
      });
      server.once("error", gescheitert);
      prozess.once("exit", () => gescheitert(new Error("beendet")));
    });
    verbindung.catch(() => {});
    const lauf: Lauf = { prozess, server, verbindung, fehlerAusgabe: [] };
    this.lauf = lauf;
    server.listen(adresse);

    verbindung.then((socket) => {
      socket.on("error", () => {}); // Abbruch meldet "exit"
      readline.createInterface({ input: socket }).on("line", (zeile) => this.verarbeite(zeile));
    }, () => {});
    readline.createInterface({ input: prozess.stderr! }).on("line", (zeile) => {
      if (!zeile.trim()) return;
      lauf.fehlerAusgabe.push(zeile.trim());
      if (lauf.fehlerAusgabe.length > 10) lauf.fehlerAusgabe.shift();
    });
    // Ein abgelöster Prozess (nach Zeitüberschreitung beendet) meldet sich ggf. noch – das betrifft den neuen nicht.
    prozess.on("error", (fehler) => {
      this.brichAb(lauf, `PowerShell ließ sich nicht starten (${fehler.message}). Outlook über COM geht nur unter Windows.`);
    });
    prozess.on("exit", (code) => {
      // stderr kann nach "exit" noch Zeilen liefern – kurz warten, damit der Grund in der Meldung steht
      setTimeout(() => {
        const grund = lauf.fehlerAusgabe.length > 0 ? `: ${lauf.fehlerAusgabe.join(" ")}` : ` (Exit-Code ${code})`;
        this.brichAb(lauf, `Die Verbindung zu Outlook (PowerShell) ist abgebrochen${grund}`);
      }, 50);
    });
    return lauf;
  }

  private verarbeite(zeile: string): void {
    let antwort: { id?: number; ok?: boolean; ergebnis?: unknown; fehler?: string };
    try {
      antwort = JSON.parse(Buffer.from(zeile.trim(), "base64").toString("utf8"));
    } catch {
      return; // Keine Antwort, sondern eine verirrte Ausgabe
    }
    const offen = antwort.id === undefined ? undefined : this.offen.get(antwort.id);
    if (!offen) return;
    this.offen.delete(antwort.id!);
    clearTimeout(offen.zeitgeber);
    if (antwort.ok) offen.erfuellen(antwort.ergebnis ?? null);
    else offen.ablehnen(new Error(antwort.fehler || `Outlook: „${offen.aktion}“ fehlgeschlagen.`));
  }

  /** Beendet den Lauf und lässt alle offenen Aufträge scheitern – nur, wenn er noch der aktuelle ist. */
  private brichAb(lauf: Lauf, grund: string): void {
    if (this.lauf !== lauf) return;
    this.lauf = null;
    const alle = [...this.offen.values()];
    this.offen.clear();
    for (const offen of alle) {
      clearTimeout(offen.zeitgeber);
      offen.ablehnen(new Error(grund));
    }
    lauf.server.close();
    lauf.verbindung.then((socket) => socket.destroy(), () => {});
    lauf.prozess.kill();
  }
}
