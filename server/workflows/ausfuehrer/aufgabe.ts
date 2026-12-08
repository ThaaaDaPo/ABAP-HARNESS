// Eine Aufgabe für einen Agenten im Lauf: anlegen (oder fortsetzen), Nachricht schicken, Ergebnis
// abholen. Benutzen der Agent-Baustein, der Orchestrator selbst und jeder Auftrag des Orchestrators.
//
// Ergebnis: bei „Text“ die letzte Antwort, bei „Struktur“ das über ergebnis_melden gemeldete und
// geprüfte Ergebnis (begrenzt viele Korrekturen). Die Prüfung sichert nur die Form, nicht den Inhalt.
//
// Freigaben und Rückfragen warten im Tool-Aufruf auf David (E-72). Wartet eine Teilausführung, wartet
// nur sie – alle anderen laufen weiter.
//
// Fortsetzen nach einer Unterbrechung (App beendet): Die Zeile im Protokoll kennt ihre Aufgabe, also
// geht es in derselben Sitzung weiter (bei Copilot mit dem bisherigen Verlauf). Offene Freigaben von
// damals bleiben bestehen: Die Ausführung wartet erneut auf David, und nach der Freigabe führt die
// Plattform den gespeicherten Aufruf genau einmal selbst aus. Der Agent erfährt das Ergebnis und die
// ausdrückliche Anweisung, nichts zu wiederholen. Ein schon gültig gemeldetes Ergebnis wird übernommen.
import fs from "node:fs";
import path from "node:path";
import type { ErgebnisForm } from "../../../gemeinsam/workflow/typen.ts";
import type { SitzungsVorgaben } from "../../chat/chat-dienst.ts";
import { holeAufgabe, legeAufgabeAn } from "../../datenbank/aufgaben.ts";
import { holeServer } from "../../datenbank/mcp-server.ts";
import { holeEintraegeDerAufgabe, offeneStatus, schliesseAb } from "../../datenbank/postfach.ts";
import { aktualisiereWartestatus, holeSchritt } from "../../datenbank/workflow-laeufe.ts";
import { laufzeitName } from "../../gateway/gateway.ts";
import type { PlattformTool } from "../../postfach/plattform-tools.ts";
import { ErgebnisAblage, ergebnisToolName, felderText } from "../ergebnis-melden.ts";
import { KnotenFehler, type SchrittKontext } from "./gemeinsam.ts";

/** So oft darf die KI ein fehlendes oder ungültiges Ergebnis nachbessern */
const korrekturen = 2;

export interface AufgabenAuftrag {
  agentId: string;
  /** Titel der Aufgabe (erscheint im Postfach) */
  titel: string;
  nachricht: string;
  form: ErgebnisForm;
  vorgaben: SitzungsVorgaben;
  /** Zusätzliche Tools (agent_beauftragen) */
  werkzeuge?: PlattformTool[];
  /** Eine vorhandene Aufgabe weiterbenutzen (gleicher Agent im selben Orchestrator) statt eine neue anzulegen */
  weiterIn?: string;
  /** Beim Fortsetzen vor der Nachricht an den Agenten: z. B. unterbrochene Aufträge erledigen. Liefert Hinweise für ihn. */
  vorFortsetzen?: () => Promise<string[]>;
  /** Bilder aus den Datei-Eingaben (absolute Pfade) – gehen mit der ersten Nachricht als Bild ans Modell */
  bilder?: string[];
}

/** Der Abschnitt „Ergebnis“ der Nachricht: wie der Agent abliefert. */
export function ergebnisAnweisung(form: ErgebnisForm): string[] {
  if (form.art === "struktur") {
    return [
      "",
      "## Ergebnis",
      `Melde dein Ergebnis zum Schluss mit dem Tool ${ergebnisToolName} – genau einmal, mit diesen Feldern:`,
      felderText(form.felder),
      "Antworte nicht stattdessen mit JSON im Text; nur der Tool-Aufruf zählt.",
    ];
  }
  return ["", "## Ergebnis", "Antworte mit dem Ergebnis als Text – vollständig, aber ohne Vorrede."];
}

/** Führt die Aufgabe aus und liefert das Ergebnis. Wirft KnotenFehler oder LaufAbbruch. */
export async function fuehreAufgabeAus(k: SchrittKontext, auftrag: AufgabenAuftrag): Promise<unknown> {
  const { db } = k.umgebung;
  const fortsetzen = k.vorher?.aufgabeId && holeAufgabe(db, k.vorher.aufgabeId) ? k.vorher.aufgabeId : null;
  // Schon gültig gemeldet, aber die Sitzung kam nicht mehr zum Ende: Das Ergebnis gilt.
  if (fortsetzen && auftrag.form.art === "struktur" && k.vorher?.ergebnis !== null && k.vorher?.ergebnis !== undefined) return k.vorher.ergebnis;

  const aufgabeId = fortsetzen ?? auftrag.weiterIn ?? legeAufgabeAn(db, auftrag.titel, auftrag.agentId, k.lauf.nr).id;
  // Die Nachricht kommt zur Eingabe der Zeile dazu (dort stehen z. B. schon Element oder Agent und Auftrag)
  const bisher = holeSchritt(db, k.lauf.nr, k.schluessel)?.eingabe;
  k.vermerke({ aufgabeId, ...(fortsetzen ? {} : { eingabe: { ...(bisher && typeof bisher === "object" ? bisher : {}), nachricht: auftrag.nachricht } }) });

  const ablage = auftrag.form.art === "struktur" ? new ErgebnisAblage(auftrag.form.felder, korrekturen, (wert) => k.vermerke({ ergebnis: wert })) : null;
  k.umgebung.bereiteAufgabeVor(aufgabeId, {
    vorgaben: auftrag.vorgaben,
    werkzeuge: [...(ablage ? [ablage.werkzeug()] : []), ...(auftrag.werkzeuge ?? [])],
    lauf: k.lauf.nr,
    schluessel: k.schluessel,
  });
  try {
    const nachricht = fortsetzen ? await fortsetzungsNachricht(k, aufgabeId, auftrag) : auftrag.nachricht;
    // Beim Fortsetzen kennt die Sitzung die Bilder schon
    const bilder = fortsetzen ? [] : kopiereBilder(auftrag.bilder ?? [], k.umgebung.chat.arbeitsordner(aufgabeId));
    return await arbeite(k, aufgabeId, nachricht, ablage, bilder);
  } finally {
    await k.umgebung.raeumeAufgabeAuf(aufgabeId);
  }
}

/**
 * Bilder in den Arbeitsordner der Aufgabe kopieren: Dort darf der Agent sie auch mit seinen Datei-Werkzeugen
 * öffnen, und die Laufzeit liest den Anhang aus einem Ordner, der zur Aufgabe gehört.
 */
function kopiereBilder(bilder: string[], arbeitsordner: string): string[] {
  const ziel = path.join(arbeitsordner, "eingaben");
  return bilder.flatMap((quelle) => {
    if (!fs.existsSync(quelle)) return [];
    fs.mkdirSync(ziel, { recursive: true });
    const kopie = path.join(ziel, path.basename(quelle));
    if (!fs.existsSync(kopie)) fs.copyFileSync(quelle, kopie);
    return [kopie];
  });
}

async function arbeite(k: SchrittKontext, aufgabeId: string, nachricht: string, ablage: ErgebnisAblage | null, bilder: string[]): Promise<unknown> {
  const antworten: string[] = [];
  const roh = () => ({ antworten, ...(ablage ? { meldungen: ablage.verlauf } : {}) });
  let text = nachricht;
  for (let versuch = 0; ; versuch++) {
    const antwort = await k.umgebung.chat.arbeiteAn(aufgabeId, text, versuch === 0 ? bilder : []);
    antworten.push(antwort.text);
    k.pruefeAbbruch();
    // Abgebrochen, ohne dass der Lauf abgebrochen ist: David hat genau diesen Agenten angehalten (V-37)
    if (antwort.abgebrochen) throw new KnotenFehler("abbruch", "Von dir abgebrochen.", roh());
    if (antwort.fehler) throw new KnotenFehler("technisch", `Die Sitzung endete mit einem Fehler: ${antwort.fehler}`, roh());
    k.vermerke({ versuche: versuch + 1, roh: roh() });

    if (ablage) {
      if (ablage.angenommen) {
        if (ablage.doppelt > 0) k.vermerke({ meldung: `Das Ergebnis wurde ${ablage.doppelt}× zusätzlich gemeldet; es gilt das erste.` });
        return ablage.wert;
      }
      if (ablage.erschoepft || versuch >= korrekturen) {
        const grund = ablage.letzteFehler.length > 0 ? `Letzte Fehler: ${ablage.letzteFehler.join(" ")}` : "Es wurde kein Ergebnis gemeldet.";
        throw new KnotenFehler("validierung", `Kein gültiges Ergebnis nach ${versuch + 1} Versuch(en). ${grund}`, roh());
      }
      k.vermerke({ meldung: `Korrektur ${versuch + 1}/${korrekturen}: ${ablage.letzteFehler.length > 0 ? "Ergebnis ungültig" : "kein Ergebnis gemeldet"}.` });
      text =
        ablage.letzteFehler.length > 0
          ? `Dein gemeldetes Ergebnis war ungültig:\n- ${ablage.letzteFehler.join("\n- ")}\nRufe ${ergebnisToolName} jetzt mit korrigierten Werten auf – nur dieser Aufruf, kein weiterer Text.`
          : `Du hast dein Ergebnis noch nicht mit ${ergebnisToolName} gemeldet. Ein Ergebnis im Text zählt nicht. Hole den Aufruf jetzt nach – nur dieser Aufruf, kein weiterer Text.`;
      continue;
    }

    // Text: Die letzte Antwort ist das Ergebnis; leer zählt nicht.
    if (antwort.text.trim()) return antwort.text.trim();
    if (versuch >= korrekturen) throw new KnotenFehler("validierung", "Es kam keine Antwort.", roh());
    text = "Deine Antwort war leer. Antworte jetzt mit dem Ergebnis als Text.";
  }
}

/**
 * Nach einer Unterbrechung: offene Freigaben und Rückfragen dieser Aufgabe zu Ende bringen (David
 * entscheidet erneut; Freigegebenes führt die Plattform genau einmal aus) und dem Agenten sagen,
 * wo er steht.
 */
async function fortsetzungsNachricht(k: SchrittKontext, aufgabeId: string, auftrag: AufgabenAuftrag): Promise<string> {
  const { db, aufrufer } = k.umgebung;
  const hinweise: string[] = [];
  const eintraege = holeEintraegeDerAufgabe(db, aufgabeId).filter((e) => e.aufgabeId === aufgabeId);

  for (const eintrag of eintraege) {
    if (eintrag.art === "meldung" || !offeneStatus.includes(eintrag.status)) continue;
    k.vermerke({ status: "wartet" });
    aktualisiereWartestatus(db, k.lauf.nr);
    k.umgebung.geaendert();
    const entscheidung = await k.umgebung.warteAufEntscheidung(aufgabeId, eintrag.nr);
    k.vermerke({ status: "laeuft" });
    aktualisiereWartestatus(db, k.lauf.nr);
    k.pruefeAbbruch();

    if (eintrag.art === "rueckfrage") {
      hinweise.push(
        entscheidung.art === "antwort"
          ? `Antwort des Nutzers auf deine Rückfrage #${eintrag.nr}:\n${entscheidung.text}`
          : `Deine Rückfrage #${eintrag.nr} wurde nicht beantwortet. Mach ohne Antwort weiter, soweit das sinnvoll ist.`,
      );
      continue;
    }
    const name = laufzeitName(eintrag);
    if (entscheidung.art === "verworfen") {
      hinweise.push(`Vorschlag #${eintrag.nr} (${name}) wurde abgelehnt und NICHT ausgeführt. Wiederhole ihn nicht und suche keinen anderen Weg dafür.`);
    } else if (entscheidung.art === "antwort") {
      hinweise.push(`Vorschlag #${eintrag.nr} (${name}) wurde NICHT ausgeführt. Der Nutzer wünscht Änderungen:\n${entscheidung.text}`);
    } else {
      hinweise.push(await fuehreFreigabeAus(k, eintrag.nr, eintrag.server, eintrag.tool, eintrag.argumente, aufrufer, k.umgebung.chat.arbeitsordner(eintrag.aufgabeId)));
    }
  }
  // Freigegeben, aber ohne Ergebnis: Der Aufruf lief womöglich gerade, als die App beendet wurde (oder schlug fehl).
  for (const eintrag of holeEintraegeDerAufgabe(db, aufgabeId)) {
    if (eintrag.aufgabeId === aufgabeId && eintrag.art === "freigabe" && eintrag.status === "freigegeben" && eintrag.ergebnis === null) {
      hinweise.push(
        `Vorschlag #${eintrag.nr} (${laufzeitName(eintrag)}) war freigegeben, aber sein Ergebnis ist unbekannt – er lief vielleicht gerade, als unterbrochen wurde, oder schlug fehl. ` +
          "Prüfe zuerst (lesend), ob er schon gewirkt hat, bevor du ihn erneut aufrufst.",
      );
    }
  }
  if (auftrag.vorFortsetzen) hinweise.push(...(await auftrag.vorFortsetzen()));

  return [
    "[Hinweis der App: Die Ausführung wurde unterbrochen und wird jetzt in derselben Sitzung fortgesetzt. Was du vorher schon getan hast, steht im Verlauf. " +
      "Wiederhole keine Tool-Aufrufe, die bereits ausgeführt wurden.]",
    ...hinweise.map((h) => `- ${h}`),
    "",
    "Zur Erinnerung deine Aufgabe:",
    "",
    auftrag.nachricht,
  ].join("\n");
}

/** Freigabe nach dem Fortsetzen: Die Plattform führt genau den gespeicherten Aufruf aus – einmal. */
async function fuehreFreigabeAus(
  k: SchrittKontext,
  nr: number,
  serverSchluessel: string,
  tool: string,
  argumente: unknown,
  aufrufer: SchrittKontext["umgebung"]["aufrufer"],
  arbeitsordner: string,
): Promise<string> {
  const name = laufzeitName({ server: serverSchluessel, tool });
  const server = holeServer(k.umgebung.db, serverSchluessel);
  let text: string;
  let fehlgeschlagen: boolean;
  if (!server) {
    text = `Der Server ${serverSchluessel} ist nicht mehr eingetragen.`;
    fehlgeschlagen = true;
  } else {
    try {
      const antwort = await aufrufer.rufeAuf(server, tool, argumente, arbeitsordner);
      text = antwort.text;
      fehlgeschlagen = antwort.fehler;
    } catch (fehler) {
      text = (fehler as Error).message;
      fehlgeschlagen = true;
    }
  }
  schliesseAb(k.umgebung.db, nr, { status: "freigegeben", ergebnis: fehlgeschlagen ? `Fehler: ${text}` : text });
  k.umgebung.geaendert();
  if (fehlgeschlagen) return `Vorschlag #${nr} (${name}) wurde freigegeben, die Ausführung durch die Plattform ist aber fehlgeschlagen: ${text}`;
  return `Vorschlag #${nr} (${name}) wurde freigegeben und von der Plattform genau einmal ausgeführt – rufe ihn NICHT noch einmal auf. Ergebnis:\n${text}`;
}

