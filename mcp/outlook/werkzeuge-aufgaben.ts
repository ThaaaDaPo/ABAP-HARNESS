// Tools für Outlook-Aufgaben (Ordner „Aufgaben“; auch in Microsoft To Do zu sehen).
import type { ToolDefinition } from "../gemeinsam/mini-server.ts";
import { jaNein, pflicht, text, wahl, type OutlookKontext } from "./eingaben.ts";
import type { Aufgabe } from "./gegenstelle.ts";
import { anzeige, leseZeit } from "./zeit.ts";

type HoleKontext = () => Promise<OutlookKontext>;

const wichtigkeiten = ["niedrig", "normal", "hoch"] as const;

function aufgabeZeile(a: Aufgabe): string {
  const merkmale = [a.faellig ? `fällig ${anzeige(a.faellig, false)}` : "", a.wichtigkeit !== "normal" ? `Wichtigkeit ${a.wichtigkeit}` : "", a.erledigt ? "erledigt" : ""].filter(Boolean);
  const notiz = a.text.trim() ? `\n  ${a.text.trim().replace(/\s+/g, " ").slice(0, 200)}` : "";
  return `- ${a.betreff}${merkmale.length ? ` (${merkmale.join(", ")})` : ""}\n  id: ${a.id}${notiz}`;
}

export function erstelleAufgabenWerkzeuge(holeKontext: HoleKontext): ToolDefinition[] {
  return [
    {
      name: "aufgaben_lesen",
      beschreibung: "Listet die Outlook-Aufgaben, offene zuerst nach Fälligkeit.",
      nurLesend: true,
      parameter: { type: "object", properties: { erledigte: { type: "boolean", description: "Auch erledigte zeigen. Standard: false" } } },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const aufgaben = await k.gegenstelle.aufgaben(jaNein(a.erledigte) === true);
        if (aufgaben.length === 0) return "Keine Aufgaben.";
        // Offene vor erledigten, dann nach Fälligkeit (ohne Datum zuletzt)
        const sortiert = [...aufgaben].sort(
          (x, y) => Number(x.erledigt) - Number(y.erledigt) || (x.faellig ?? "9999").localeCompare(y.faellig ?? "9999"),
        );
        return sortiert.map(aufgabeZeile).join("\n");
      },
    },
    {
      name: "aufgabe_anlegen",
      beschreibung: "Legt eine Outlook-Aufgabe an.",
      nurLesend: false,
      parameter: {
        type: "object",
        properties: {
          betreff: { type: "string" },
          faellig: { type: "string", description: "Fälligkeitsdatum, z. B. 2026-12-18" },
          text: { type: "string" },
          wichtigkeit: { type: "string", enum: wichtigkeiten },
        },
        required: ["betreff"],
      },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const aufgabe = {
          betreff: pflicht(a.betreff, "den betreff"),
          faellig: leseZeit(a.faellig, "faellig"),
          text: text(a.text),
          wichtigkeit: wahl(a.wichtigkeit, wichtigkeiten, "wichtigkeit") ?? "normal",
        };
        const id = await k.gegenstelle.legeAufgabeAn(aufgabe);
        return `Aufgabe angelegt: ${aufgabe.betreff}${aufgabe.faellig ? `, fällig ${anzeige(aufgabe.faellig, false)}` : ""}.\nid: ${id}`;
      },
    },
    {
      name: "aufgabe_erledigen",
      beschreibung: "Markiert eine Outlook-Aufgabe als erledigt.",
      nurLesend: false,
      parameter: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const betreff = await k.gegenstelle.erledigeAufgabe(pflicht(a.id, "die id"));
        return `Erledigt: ${betreff}.`;
      },
    },
  ];
}
