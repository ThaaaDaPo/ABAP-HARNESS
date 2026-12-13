// Was der Editor für Instructions und Skills anbietet: die Felder im Kopf und die Abschnitte, die sich
// bewährt haben. Technisch Pflicht sind nur name und description eines Skills – Überschriften wirken nicht
// von selbst, sie geben dem Modell Struktur. Die Hinweise sagen, was in einen Abschnitt gehört; in die Datei
// kommen sie nicht.
import { istSkript } from "../../../gemeinsam/skills.ts";

export type DateiArt = "skill" | "instruction" | "markdown";

export interface FeldVorlage {
  schluessel: string;
  titel: string;
  hinweis: string;
  pflicht?: boolean;
  mehrzeilig?: boolean;
  /** Höchstlänge laut Standard – darüber warnt der Editor */
  max?: number;
  /** Nur anzeigen (der Name eines Skills ändert sich über „Umbenennen“, weil der Ordner mitgeht) */
  nurLesen?: boolean;
  platzhalter?: string;
}

export const skillFelder: FeldVorlage[] = [
  {
    schluessel: "name",
    titel: "Name",
    pflicht: true,
    nurLesen: true,
    hinweis: "Unter diesem Namen kennt Copilot den Skill; er ist gleich dem Ordnernamen. Ändern über „Umbenennen“.",
  },
  {
    schluessel: "description",
    titel: "Beschreibung",
    pflicht: true,
    mehrzeilig: true,
    max: 1024,
    hinweis:
      "Das Wichtigste am Skill: Nur diesen Text sieht der Agent, bevor er den Skill lädt. Sag, was der Skill tut und wann er gebraucht wird – mit den Wörtern, die in Aufgaben vorkommen.",
    platzhalter: "Prüft ABAP-Klassen nach Clean ABAP. Benutzen bei Code-Reviews und bevor Klassen aktiviert werden.",
  },
  { schluessel: "license", titel: "Lizenz", hinweis: "Optional, z. B. MIT oder „Intern“." },
  { schluessel: "compatibility", titel: "Voraussetzungen", max: 500, hinweis: "Optional: was der Skill braucht, z. B. „ADT-MCP, Node 22“." },
  {
    schluessel: "allowed-tools",
    titel: "Erlaubte Tools",
    hinweis:
      "Optional, experimentell: Tools, die Copilot ohne Nachfrage zulässt, solange der Skill aktiv ist. Die Regeln und Sperren dieser App gelten trotzdem.",
  },
];

export const instructionFelder: FeldVorlage[] = [
  {
    schluessel: "description",
    titel: "Beschreibung",
    mehrzeilig: true,
    hinweis: "Kurz, worum es geht – steht auf der Agenten-Seite neben der Instruction.",
  },
  {
    schluessel: "applyTo",
    titel: "Gilt für Dateien (applyTo)",
    hinweis: "Muster wie **/*.abap. Wirkt in VS Code und Eclipse; in dieser App gehen Instructions immer ganz an die zugeordneten Agenten.",
  },
];

export function felderFuer(art: DateiArt): FeldVorlage[] {
  return art === "skill" ? skillFelder : art === "instruction" ? instructionFelder : [];
}

export interface AbschnittVorlage {
  titel: string;
  hinweis: string;
  text: string;
}

const skillAbschnitte: AbschnittVorlage[] = [
  {
    titel: "Wann verwenden",
    hinweis: "Situationen und Stichwörter, bei denen der Skill passt – ergänzt die Beschreibung im Kopf.",
    text: "- Wenn …\n- Bei …",
  },
  {
    titel: "Wann nicht",
    hinweis: "Abgrenzung zu anderen Skills und Aufgaben, damit der Agent nicht den falschen nimmt.",
    text: "- Nicht für …",
  },
  {
    titel: "Workflow",
    hinweis: "Die Schritte in fester Reihenfolge: nummeriert, je Schritt ein Tun. Das ist meist der wichtigste Abschnitt.",
    text: "1. …\n2. …\n3. …",
  },
  {
    titel: "Checkliste",
    hinweis: "Bei vielen Schritten: Der Agent übernimmt die Liste in seine Antwort und hakt ab, was erledigt ist.",
    text: "- [ ] …\n- [ ] …\n- [ ] …",
  },
  {
    titel: "Prüfschleife",
    hinweis: "Wie der Agent sein Ergebnis prüft und nachbessert: prüfen → korrigieren → wiederholen, bis alles passt.",
    text: "1. Ergebnis prüfen: …\n2. Gibt es Fehler: korrigieren und erneut prüfen.\n3. Erst weitermachen, wenn die Prüfung ohne Fehler durchläuft.",
  },
  {
    titel: "Beispiele",
    hinweis: "Ein, zwei konkrete Fälle mit Eingabe und erwarteter Ausgabe. Beispiele steuern stärker als Beschreibungen.",
    text: "**Eingabe:** …\n\n**Ausgabe:**\n\n```\n…\n```",
  },
  {
    titel: "Ausgabeformat",
    hinweis: "Wie das Ergebnis aussehen soll – am besten als Vorlage zum Ausfüllen.",
    text: "```markdown\n## Ergebnis\n\n…\n```",
  },
  {
    titel: "Regeln",
    hinweis: "Was immer gilt: Muss- und Darf-nicht-Regeln, kurz und eindeutig.",
    text: "- Immer …\n- Nie …",
  },
  {
    titel: "Fallstricke",
    hinweis: "Bekannte Fehler und Sonderfälle, an denen Agenten scheitern.",
    text: "- …",
  },
];

const instructionAbschnitte: AbschnittVorlage[] = [
  { titel: "Kontext", hinweis: "Worum es geht: System, Projekt, Zielgruppe – was der Agent wissen muss, um die Regeln zu verstehen.", text: "…" },
  { titel: "Regeln", hinweis: "Muss-Regeln, kurz und prüfbar. Eine Regel je Zeile.", text: "- Immer …\n- …" },
  { titel: "Verboten", hinweis: "Was der Agent nie tun soll – gern mit kurzem Grund, dann hält er sich eher daran.", text: "- Nie …" },
  {
    titel: "Namenskonventionen",
    hinweis: "Präfixe und Schreibweisen, am besten als Tabelle mit Beispiel.",
    text: "| Objekt | Muster | Beispiel |\n|---|---|---|\n| Klasse | ZCL_… | ZCL_RECHNUNG |",
  },
  {
    titel: "Beispiele",
    hinweis: "Gut und schlecht nebeneinander – das zeigt schneller als jede Regel, was gemeint ist.",
    text: "**Gut:**\n\n```abap\n…\n```\n\n**Schlecht:**\n\n```abap\n…\n```",
  },
  { titel: "Ablauf", hinweis: "Wenn die Arbeit in festen Schritten geht: nummeriert, je Schritt ein Tun.", text: "1. …\n2. …" },
  { titel: "Werkzeuge", hinweis: "Welche Tools wofür, z. B. erst Syntaxprüfung über ADT, dann aktivieren.", text: "- …" },
];

/** „Dateien im Skill“: aus den Dateien, die wirklich da sind – mit Platz für das Wann */
export function dateienAbschnitt(dateien: string[]): AbschnittVorlage {
  const zeilen = dateien
    .filter((d) => !d.endsWith("/"))
    .map((d) => {
      if (istSkript(d)) return `- \`${d}\` – mit skript_ausfuehren starten, wenn …`;
      if (d.startsWith("references/")) return `- \`${d}\` – lesen, wenn …`;
      return `- \`${d}\` – …`;
    });
  return {
    titel: "Dateien im Skill",
    hinweis:
      "Wann der Agent welche Datei liest bzw. welches Skript startet. Lange Details gehören nach references/ – so bleibt die SKILL.md kurz (unter 500 Zeilen).",
    text: zeilen.length > 0 ? zeilen.join("\n") : "- `references/…` – lesen, wenn …\n- `scripts/…` – mit skript_ausfuehren starten, wenn …",
  };
}

export function abschnitteFuer(art: DateiArt, dateien: string[]): AbschnittVorlage[] {
  if (art === "skill") return [...skillAbschnitte, dateienAbschnitt(dateien)];
  return instructionAbschnitte;
}

/** Der Hinweis zu einem vorhandenen Abschnitt, wenn sein Titel zu einer Vorlage passt */
export function hinweisZu(titel: string, vorlagen: AbschnittVorlage[]): string | null {
  const klein = titel.trim().toLowerCase();
  return vorlagen.find((v) => v.titel.toLowerCase() === klein)?.hinweis ?? null;
}

/** Inhalt neuer Dateien im Skill, je nach Endung */
export function neueDateiInhalt(datei: string): string {
  const name = datei.split("/").pop() ?? datei;
  if (/\.m?js$/i.test(name)) {
    return `// ${name} – gestartet vom Agenten mit skript_ausfuehren.\n// Argumente: process.argv.slice(2). Arbeitsordner der Aufgabe: process.cwd(). Ordner des Skills: process.env.SKILL_ORDNER\n\nconst argumente = process.argv.slice(2);\nconsole.log("Argumente:", argumente.join(" "));\n`;
  }
  if (/\.ps1$/i.test(name)) {
    return `# ${name} – gestartet vom Agenten mit skript_ausfuehren.\n# Argumente: $args. Arbeitsordner der Aufgabe: Get-Location. Ordner des Skills: $env:SKILL_ORDNER\n\nWrite-Output "Argumente: $args"\n`;
  }
  if (/\.md$/i.test(name)) return `# ${name.replace(/\.md$/i, "")}\n\n`;
  return "";
}
