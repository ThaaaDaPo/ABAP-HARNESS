// Eigene Tools der App, die jeder Agent bekommt. Sie gehören zum Postfach:
// - rueckfrage_stellen: stellt dem Nutzer eine Frage (E-47). Der Aufruf wartet auf Davids Antwort
//                       und liefert sie als Ergebnis (E-54) – im Chat wie im Workflow. Im Chat erscheint
//                       sie als Fragedialog: bis zu vier Fragen, je mit Antwortvorschlägen zum Anklicken (E-110).
// Beide Laufzeiten (Copilot und Simulation) rufen dieselben Funktionen auf.
import type { DialogFrage, Ereignis } from "../../gemeinsam/typen.ts";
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
  /** Workflow oder Auftrag eines Orchestrators: Eine verworfene Rückfrage beendet nicht die Aufgabe. */
  reagiertSelbst?: boolean;
}

export function erstellePlattformTools(kontext: PlattformKontext): PlattformTool[] {
  return [rueckfrageStellen(kontext)];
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

function rueckfrageStellen({ db, aufgabeId, melde, warteAufNutzer, reagiertSelbst }: PlattformKontext): PlattformTool {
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
        return reagiertSelbst
          ? "Der Nutzer hat die Rückfrage nicht beantwortet. Mach ohne Antwort weiter, soweit das sinnvoll ist, und nenne im Ergebnis, was offen bleibt."
          : "Der Nutzer hat die Rückfrage verworfen. Die Aufgabe ist abgebrochen.";
      });
    },
  };
}
