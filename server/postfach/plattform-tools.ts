// Eigene Tools der App, die jeder Agent bekommt:
// - rueckfrage_stellen: stellt dem Nutzer eine Frage (E-47). Der Aufruf wartet auf Davids Antwort
//                       und liefert sie als Ergebnis (E-54) – im Chat wie im Workflow. Im Chat erscheint
//                       sie als Fragedialog: bis zu vier Fragen, je mit Antwortvorschlägen zum Anklicken (E-110).
//                       Beantwortet David sie nicht, macht der Agent ohne Antwort weiter (E-158).
// - plan_setzen:        der Plan des Agenten als Liste zum Abhaken – rechts in der Chat-Spalte (E-160)
// - datei_bereitstellen: eine Datei aus dem Arbeitsordner zum Download im Chat (E-159)
// - word_erstellen, excel_erstellen, powerpoint_erstellen: Office-Datei erzeugen und bereitstellen (E-161, E-169, office-werkzeuge.ts)
// Beide Laufzeiten (Copilot und Simulation) rufen dieselben Funktionen auf.
// Sie gehören mit den Projekt-Werkzeugen zu den eingebauten Werkzeugen (E-162): Regeln je Agent wie bei
// MCP-Tools, voreingestellt Erlauben (gemeinsam/eingebaut.ts, angewendet in gateway/eingebaute-werkzeuge.ts).
import type { DialogFrage, Ereignis, PlanSchritt } from "../../gemeinsam/typen.ts";
import { stelleBereit } from "../dateien/bereitstellen.ts";
import { erstelleOfficeWerkzeuge } from "../dateien/office-werkzeuge.ts";
import { werkzeugBeschreibungen } from "../projekte/projekt-werkzeuge.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import * as postfach from "../datenbank/postfach.ts";
import type { NutzerEntscheidung } from "./entscheidungen.ts";

export interface PlattformTool {
  name: string;
  beschreibung: string;
  /** JSON-Schema der Argumente */
  parameter: Record<string, unknown>;
  /** Gibt den Text zurück, den der Agent als Ergebnis bekommt. */
  fuehreAus(argumente: any): string | Promise<string>;
}

export interface PlattformKontext {
  db: Datenbank;
  aufgabeId: string;
  melde: (ereignis: Ereignis) => void;
  /** Wartet auf Davids Antwort (im Chat oder im Postfach). */
  warteAufNutzer: (nr: number) => Promise<NutzerEntscheidung>;
  /** Arbeitsordner der Aufgabe – nur Dateien darin lassen sich bereitstellen */
  arbeitsordner: string;
  /** Stand einer Datei merken, bevor ein Werkzeug sie schreibt (Spalte rechts im Chat) */
  vorSchreiben?: (pfad: string) => void;
}

export function erstellePlattformTools(kontext: PlattformKontext): PlattformTool[] {
  return [rueckfrageStellen(kontext), planSetzen(kontext), dateiBereitstellen(kontext), ...erstelleOfficeWerkzeuge(kontext)];
}

/** Für die Agenten-Seite: so stehen die eingebauten Werkzeuge beim Modell – Name → Beschreibung */
export function eingebauteBeschreibungen(): Record<string, string> {
  // Die Werkzeuge nur erzeugen, um ihre Beschreibung zu lesen – ausgeführt wird hier nichts
  const ohneKontext = { aufgabeId: "", arbeitsordner: "", melde: () => {} } as unknown as PlattformKontext;
  return Object.fromEntries([...erstellePlattformTools(ohneKontext), ...werkzeugBeschreibungen()].map((t) => [t.name, t.beschreibung]));
}

/**
 * Liest die Fragen aus den Argumenten. Ältere Aufrufe (und schlichte Modelle) schicken nur `frage` als Text –
 * das bleibt eine Frage ohne Vorschläge.
 */
export function leseFragen(argumente: any): DialogFrage[] {
  const liste = Array.isArray(argumente?.fragen) ? argumente.fragen : [];
  const fragen: DialogFrage[] = liste.slice(0, 4).flatMap((f: any) => {
    const frage = String(f?.frage ?? "").trim();
    if (!frage) return [];
    const optionen = Array.isArray(f?.optionen) ? f.optionen.map((o: unknown) => String(o).trim()).filter(Boolean).slice(0, 6) : [];
    return [{ frage, ...(optionen.length > 0 ? { optionen } : {}), ...(f?.mehrfach === true && optionen.length > 0 ? { mehrfach: true } : {}) }];
  });
  const text = String(argumente?.frage ?? "").trim();
  if (fragen.length === 0 && text) return [{ frage: text }];
  return fragen;
}

/** Alle Fragen als ein Text – so steht die Rückfrage im Postfach und in der Übergabenotiz. */
export function fragenText(fragen: DialogFrage[]): string {
  if (fragen.length === 1) return fragen[0].frage;
  return fragen.map((f, i) => `${i + 1}. ${f.frage}`).join("\n");
}

function rueckfrageStellen({ db, aufgabeId, melde, warteAufNutzer }: PlattformKontext): PlattformTool {
  return {
    name: "rueckfrage_stellen",
    beschreibung:
      "Stellt dem Nutzer eine Rückfrage. Nur für Fragen, an denen das Ergebnis wesentlich hängt " +
      "und die du nicht selbst klären kannst. Bündle zusammengehörige Fragen in einem Aufruf (höchstens vier). " +
      "Gib zu jeder Frage, wo möglich, 2–4 kurze Antwortvorschläge an – der Nutzer klickt einen an oder schreibt selbst. " +
      "Das Tool wartet, bis der Nutzer geantwortet hat, und liefert seine Antwort.",
    parameter: {
      type: "object",
      properties: {
        fragen: {
          type: "array",
          minItems: 1,
          maxItems: 4,
          description: "Die Fragen, jeweils mit dem nötigen Zusammenhang, damit sie ohne den Chat verständlich sind",
          items: {
            type: "object",
            properties: {
              frage: { type: "string", description: "Die Frage" },
              optionen: { type: "array", items: { type: "string" }, description: "Kurze Antwortvorschläge (optional, 2–4)" },
              mehrfach: { type: "boolean", description: "Mehrere Vorschläge gleichzeitig wählbar" },
            },
            required: ["frage"],
          },
        },
      },
      required: ["fragen"],
    },
    fuehreAus(argumente) {
      const fragen = leseFragen(argumente);
      if (fragen.length === 0) return "Fehler: Die Rückfrage ist leer.";
      const frage = fragenText(fragen);
      const nr = postfach.legeAb(db, { aufgabeId, art: "rueckfrage", server: "", tool: "rueckfrage_stellen", argumente: { frage, fragen } });
      melde({ art: "postfach", postfachNr: nr, eintragsArt: "rueckfrage", toolName: "rueckfrage_stellen" });
      return warteAufNutzer(nr).then((entscheidung) => {
        if (entscheidung.art === "antwort") return `Antwort des Nutzers:\n${entscheidung.text}`;
        return "Der Nutzer hat die Rückfrage nicht beantwortet. Mach ohne Antwort weiter, soweit das sinnvoll ist, und nenne im Ergebnis, was offen bleibt.";
      });
    },
  };
}

const planStatus = new Set<PlanSchritt["status"]>(["offen", "laeuft", "erledigt"]);

/** Liest die Schritte aus den Argumenten; Unbekanntes wird „offen“ */
export function leseSchritte(argumente: any): PlanSchritt[] {
  const liste = Array.isArray(argumente?.schritte) ? argumente.schritte : [];
  return liste.slice(0, 30).flatMap((s: any) => {
    const text = String(s?.text ?? "").trim();
    if (!text) return [];
    return [{ text, status: planStatus.has(s?.status) ? s.status : "offen" }];
  });
}

function planSetzen({ melde }: PlattformKontext): PlattformTool {
  return {
    name: "plan_setzen",
    beschreibung:
      "Zeigt dem Nutzer deinen Plan als Liste zum Abhaken. Nur bei Aufgaben mit mehreren Schritten. " +
      "Rufe es am Anfang mit allen Schritten auf und danach jedes Mal mit der ganzen Liste, wenn du einen Schritt beginnst " +
      "oder erledigt hast (höchstens ein Schritt „laeuft“).",
    parameter: {
      type: "object",
      properties: {
        schritte: {
          type: "array",
          description: "Der ganze Plan, in Reihenfolge",
          items: {
            type: "object",
            properties: {
              text: { type: "string", description: "Kurz, was in diesem Schritt passiert" },
              status: { type: "string", enum: ["offen", "laeuft", "erledigt"] },
            },
            required: ["text", "status"],
          },
        },
      },
      required: ["schritte"],
    },
    fuehreAus(argumente) {
      const schritte = leseSchritte(argumente);
      if (schritte.length === 0) return "Fehler: Der Plan ist leer.";
      melde({ art: "plan", schritte });
      return `Plan aktualisiert (${schritte.filter((s) => s.status === "erledigt").length} von ${schritte.length} erledigt).`;
    },
  };
}

function dateiBereitstellen({ melde, arbeitsordner }: PlattformKontext): PlattformTool {
  return {
    name: "datei_bereitstellen",
    beschreibung:
      "Stellt dem Nutzer eine Datei aus deinem Arbeitsverzeichnis im Chat zum Download bereit. Lege die Datei vorher " +
      "im Arbeitsverzeichnis an (z. B. Markdown, CSV, Text, Quelltext, JSON) und rufe dann dieses Werkzeug auf. " +
      "Nur für Dateien, die der Nutzer haben möchte – nicht für Zwischenstände. Word, Excel und PowerPoint erzeugst du mit " +
      "word_erstellen, excel_erstellen bzw. powerpoint_erstellen, die stellen ihre Datei selbst bereit.",
    parameter: {
      type: "object",
      properties: {
        pfad: { type: "string", description: "Pfad der Datei relativ zum Arbeitsverzeichnis, z. B. bericht.md" },
        beschreibung: { type: "string", description: "Ein kurzer Satz, was in der Datei steht (optional)" },
      },
      required: ["pfad"],
    },
    fuehreAus(argumente) {
      return stelleBereit(melde, arbeitsordner, String(argumente?.pfad ?? ""), String(argumente?.beschreibung ?? ""));
    },
  };
}
