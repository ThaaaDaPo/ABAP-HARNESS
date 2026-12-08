// ergebnis_melden: Darüber liefert ein Agent oder Orchestrator das Ergebnis eines Workflow-Bausteins in
// genau der Form, die der Baustein verlangt. Das Tool wird je Ausführung neu angelegt; sein
// Parameter-Schema ist die konfigurierte Ergebnisstruktur (mit Auswahlwerten, Pflichtfeldern und
// verschachtelten Feldern). Funktioniert mit jedem Modell, das Tools aufrufen kann.
//
// Regeln:
// - Das Backend prüft jedes gemeldete Ergebnis streng gegen das Schema (nichts wird umgedeutet).
// - Ungültig: Die KI bekommt die Fehler zurück und darf korrigieren – begrenzt.
// - Gültig: Das Ergebnis ist verbindlich und wird sofort gespeichert (beiAnnahme) – so geht es auch
//   bei einer Unterbrechung nicht verloren. Weitere Meldungen werden abgelehnt und gezählt; es gilt
//   immer das erste gültige Ergebnis.
// - Zugeordnet wird es von der Engine (diese Ablage gehört genau einer Ausführung eines Schritts) –
//   die KI muss nicht sagen, zu welchem Schritt oder Durchlauf es gehört.
// Die Prüfung sichert nur die technische Verwendbarkeit, nicht, dass der Inhalt fachlich stimmt.
import { alsJsonSchema, pruefeWert } from "../../gemeinsam/workflow/schema.ts";
import type { DatenSchema, SchemaFeld } from "../../gemeinsam/workflow/typen.ts";
import type { PlattformTool } from "../postfach/plattform-tools.ts";

export const ergebnisToolName = "ergebnis_melden";

export class ErgebnisAblage {
  readonly schema: DatenSchema;
  /** So viele ungültige Meldungen sind erlaubt, danach nimmt das Tool nichts mehr an */
  readonly hoechstensUngueltig: number;
  /** Das verbindliche Ergebnis; undefined, solange nichts gültig gemeldet wurde */
  wert: unknown = undefined;
  angenommen = false;
  ungueltig = 0;
  /** Meldungen nach dem verbindlichen Ergebnis */
  doppelt = 0;
  letzteFehler: string[] = [];
  /** Alle Meldungen, wie sie kamen – für das Roh-Ergebnis im Protokoll */
  readonly verlauf: { argumente: unknown; angenommen: boolean; fehler: string[] }[] = [];

  private beiAnnahme: (wert: unknown) => void;

  constructor(felder: SchemaFeld[], hoechstensUngueltig: number, beiAnnahme: (wert: unknown) => void = () => {}) {
    this.schema = { typ: "objekt", felder };
    this.hoechstensUngueltig = hoechstensUngueltig;
    this.beiAnnahme = beiAnnahme;
  }

  /** Verarbeitet eine Meldung und liefert den Text, den die KI als Tool-Ergebnis bekommt. */
  melde(argumente: unknown): string {
    if (this.angenommen) {
      this.doppelt++;
      this.verlauf.push({ argumente, angenommen: false, fehler: ["schon gemeldet"] });
      return "Fehler: Das Ergebnis dieses Schritts ist bereits verbindlich gemeldet. Weitere Meldungen werden ignoriert. Beende deine Antwort.";
    }
    if (this.ungueltig > this.hoechstensUngueltig) {
      return "Fehler: Zu viele ungültige Meldungen – dieser Schritt nimmt keine Ergebnisse mehr an. Beende deine Antwort.";
    }
    const fehler = pruefeWert(this.schema, argumente, "ergebnis");
    this.verlauf.push({ argumente, angenommen: fehler.length === 0, fehler });
    if (fehler.length > 0) {
      this.ungueltig++;
      this.letzteFehler = fehler;
      const rest = this.hoechstensUngueltig - this.ungueltig + 1;
      return `Fehler: Das Ergebnis passt nicht zur verlangten Struktur:\n- ${fehler.join("\n- ")}\n` +
        (rest > 0 ? `Korrigiere es und rufe ${ergebnisToolName} erneut auf (noch ${rest} Versuch${rest === 1 ? "" : "e"}).` : "Es sind keine Versuche mehr übrig.");
    }
    this.wert = argumente;
    this.angenommen = true;
    this.beiAnnahme(argumente);
    return "Ergebnis übernommen. Der Schritt ist erledigt – beende deine Antwort ohne weiteren Text.";
  }

  get erschoepft(): boolean {
    return !this.angenommen && this.ungueltig > this.hoechstensUngueltig;
  }

  werkzeug(): PlattformTool {
    return {
      name: ergebnisToolName,
      beschreibung:
        "Meldet das Ergebnis dieses Workflow-Bausteins an die Plattform. Am Ende genau einmal aufrufen, mit allen Pflichtfeldern " +
        "und nur den erlaubten Werten. Danach ist der Schritt erledigt; es braucht keinen weiteren Text.",
      parameter: alsJsonSchema(this.schema),
      fuehreAus: (argumente) => this.melde(argumente),
    };
  }
}

/** Beschreibung der verlangten Felder für die Nachricht an die KI. */
export function felderText(felder: SchemaFeld[], einzug = ""): string {
  return felder
    .map((f) => {
      const art =
        f.typ === "auswahl"
          ? `genau einer der Werte ${(f.werte ?? []).map((w) => `"${w}"`).join(", ")}`
          : { text: "Text", zahl: "Zahl", ganzzahl: "Ganzzahl", ja_nein: "true/false", liste: "Liste", objekt: "Objekt", beliebig: "beliebig", auswahl: "" }[f.typ];
      const zeile = `${einzug}- ${f.name} (${art}${f.pflicht ? ", Pflicht" : ", optional"})${f.beschreibung ? `: ${f.beschreibung}` : ""}`;
      const innen =
        f.typ === "objekt" && f.felder ? `\n${felderText(f.felder, `${einzug}  `)}` : f.typ === "liste" && f.element?.typ === "objekt" && f.element.felder ? `\n${einzug}  je Element:\n${felderText(f.element.felder, `${einzug}  `)}` : "";
      return zeile + innen;
    })
    .join("\n");
}
