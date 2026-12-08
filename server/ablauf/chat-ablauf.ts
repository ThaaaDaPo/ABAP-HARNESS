// Der Ablauf-Baum der Aufträge eines Orchestrators im Chat: je Auftrag der beauftragte Agent mit
// seinen Tool-Aufrufen, Rückfragen, Nachrichten und Workflows, die er gestartet hat. Grundlage sind die
// Ereignisse auftrag_start/auftrag_ende im Chat und der Verlauf der beauftragten Aufgabe.
import type { AblaufKnoten, AblaufStatus, ChatAblauf } from "../../gemeinsam/ablauf.ts";
import type { GespeichertesEreignis } from "../../gemeinsam/typen.ts";
import { holeAufgabe } from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { aktivitaet, creditsIm, sortiert } from "./aktivitaet.ts";
import { reicheWartenHoch, unterlaeufe } from "./lauf-ablauf.ts";

type Ende = Extract<GespeichertesEreignis, { art: "auftrag_ende" }>;

/** `arbeitet`: Ist der beauftragte Agent gerade dran (auch wartend)? Ohne Ende und ohne Arbeit ist der Auftrag unterbrochen. */
export function ablaufDesChats(db: Datenbank, chatId: string, arbeitet: (aufgabeId: string) => boolean): ChatAblauf {
  const ereignisse = holeEreignisse(db, chatId);
  const enden = new Map<string, Ende>();
  for (const e of ereignisse) if (e.art === "auftrag_ende") enden.set(e.auftragId, e);

  const ergebnis: ChatAblauf = {};
  for (const start of ereignisse) {
    if (start.art !== "auftrag_start") continue;
    const ende = enden.get(start.auftragId);
    const laeuft = !ende && arbeitet(start.aufgabeId);
    let status: AblaufStatus;
    if (ende) status = ende.abgebrochen ? "abgebrochen" : ende.erfolgreich ? "fertig" : "fehler";
    else if (laeuft) status = holeAufgabe(db, start.aufgabeId)?.status === "wartet" ? "wartet" : "laeuft";
    else status = "abgebrochen";

    const abschnitt = { aufgabeId: start.aufgabeId, von: start.zeitpunkt, bis: ende?.zeitpunkt ?? null };
    // Beim Abbruch ist ende.ergebnis der Hinweis an den Orchestrator – David reicht die kurze Fassung
    let meldung: string | undefined;
    if (ende?.abgebrochen) meldung = "Von dir abgebrochen.";
    else if (ende && !ende.erfolgreich) meldung = ende.ergebnis;
    else if (!ende && !laeuft) meldung = "Unterbrochen.";
    const knoten: AblaufKnoten = {
      id: `a:${start.auftragId}`,
      art: "auftrag",
      titel: `Auftrag an ${start.agentName}`,
      agent: start.agentName,
      text: start.auftrag,
      status,
      ...(meldung ? { meldung } : {}),
      gestartetAm: start.zeitpunkt,
      beendetAm: abschnitt.bis,
      credits: creditsIm(db, abschnitt),
      aufgabeId: start.aufgabeId,
      ...(laeuft ? { abbrechen: { art: "aufgabe" as const, aufgabeId: start.aufgabeId } } : {}),
      kinder: sortiert([...aktivitaet(db, { ...abschnitt, aktiv: laeuft }), ...unterlaeufe(db, start.aufgabeId, abschnitt)]),
    };
    reicheWartenHoch(knoten);
    ergebnis[start.auftragId] = knoten;
  }
  return ergebnis;
}
