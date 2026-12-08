// Der Ablauf-Baum der Aufträge eines Orchestrators im Chat: je Auftrag der beauftragte Agent mit
// seinen Tool-Aufrufen, Rückfragen, Nachrichten und Workflows, die er gestartet hat. Grundlage sind die
// Ereignisse auftrag_start/auftrag_ende im Chat und der Verlauf der beauftragten Aufgabe.
//
// Verschachtelt (E-117): Beauftragt ein beauftragter Orchestrator weiter, stehen seine auftrag_start/-ende
// in seinem eigenen Verlauf. Daraus werden Kinder seines Auftrags – so tief, wie es geht.
import type { AblaufKnoten, AblaufStatus, ChatAblauf } from "../../gemeinsam/ablauf.ts";
import type { GespeichertesEreignis } from "../../gemeinsam/typen.ts";
import { holeAufgabe } from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { aktivitaet, creditsIm, imAbschnitt, sortiert, type Eintrag } from "./aktivitaet.ts";
import { reicheWartenHoch, unterlaeufe } from "./lauf-ablauf.ts";

type Ende = Extract<GespeichertesEreignis, { art: "auftrag_ende" }>;

/** `arbeitet`: Ist der beauftragte Agent gerade dran (auch wartend)? Ohne Ende und ohne Arbeit ist der Auftrag unterbrochen. */
export function ablaufDesChats(db: Datenbank, chatId: string, arbeitet: (aufgabeId: string) => boolean): ChatAblauf {
  const ergebnis: ChatAblauf = {};
  for (const { auftragId, knoten } of auftraegeVon(db, chatId, null, arbeitet)) {
    reicheWartenHoch(knoten);
    ergebnis[auftragId] = knoten;
  }
  return ergebnis;
}

/** Die Aufträge, die der Agent der Aufgabe erteilt hat – bei einem Beauftragten nur die im Abschnitt seines Auftrags. */
function auftraegeVon(
  db: Datenbank,
  aufgabeId: string,
  abschnitt: { von: string; bis: string | null } | null,
  arbeitet: (aufgabeId: string) => boolean,
): { auftragId: string; zeit: string; knoten: AblaufKnoten }[] {
  const ereignisse = holeEreignisse(db, aufgabeId);
  const enden = new Map<string, Ende>();
  for (const e of ereignisse) if (e.art === "auftrag_ende") enden.set(e.auftragId, e);

  return ereignisse.flatMap((start) => {
    if (start.art !== "auftrag_start" || (abschnitt && !imAbschnitt(start.zeitpunkt, abschnitt))) return [];
    const ende = enden.get(start.auftragId);
    const laeuft = !ende && arbeitet(start.aufgabeId);
    let status: AblaufStatus;
    if (ende) status = ende.abgebrochen ? "abgebrochen" : ende.erfolgreich ? "fertig" : "fehler";
    else if (laeuft) status = holeAufgabe(db, start.aufgabeId)?.status === "wartet" ? "wartet" : "laeuft";
    else status = "abgebrochen";

    const eigener = { aufgabeId: start.aufgabeId, von: start.zeitpunkt, bis: ende?.zeitpunkt ?? null };
    // Beim Abbruch ist ende.ergebnis der Hinweis an den Orchestrator – David reicht die kurze Fassung
    let meldung: string | undefined;
    if (ende?.abgebrochen) meldung = "Von dir abgebrochen.";
    else if (ende && !ende.erfolgreich) meldung = ende.ergebnis;
    else if (!ende && !laeuft) meldung = "Unterbrochen.";
    const weiter: Eintrag[] = auftraegeVon(db, start.aufgabeId, eigener, arbeitet).map(({ zeit, knoten }) => ({ zeit, knoten }));
    const knoten: AblaufKnoten = {
      id: `a:${start.auftragId}`,
      art: "auftrag",
      titel: `Auftrag an ${start.agentName}`,
      agent: start.agentName,
      text: start.auftrag,
      status,
      ...(meldung ? { meldung } : {}),
      gestartetAm: start.zeitpunkt,
      beendetAm: eigener.bis,
      credits: creditsIm(db, eigener),
      aufgabeId: start.aufgabeId,
      ...(laeuft ? { abbrechen: { art: "aufgabe" as const, aufgabeId: start.aufgabeId } } : {}),
      kinder: sortiert([...aktivitaet(db, { ...eigener, aktiv: laeuft }), ...unterlaeufe(db, start.aufgabeId, eigener), ...weiter]),
    };
    return [{ auftragId: start.auftragId, zeit: start.zeitpunkt, knoten }];
  });
}
