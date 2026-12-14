// HTTP-Schnittstelle für geplante Aufgaben und ihre Läufe. Ein Lauf ist eine Aufgabe – Verlauf,
// Nachrichten und Abbrechen gehen über /api/aufgaben wie bei jedem Chat.
import { Router } from "express";
import type { GeplantDienst } from "../geplant/geplant-dienst.ts";

export function routenGeplant(dienst: GeplantDienst): Router {
  const router = Router();

  router.get("/", (_anfrage, antwort) => {
    antwort.json(dienst.alle());
  });

  // Zähler in der Navigation: beendete Läufe, die David noch nicht gesehen hat
  router.get("/anzahl-neu", (_anfrage, antwort) => {
    antwort.json({ anzahl: dienst.anzahlNeue() });
  });

  // „Fertig“ im Postfach: beendete Läufe aller geplanten Aufgaben
  router.get("/fertig", (_anfrage, antwort) => {
    antwort.json(dienst.fertigeLaeufe());
  });

  // Alle beendeten Läufe als gesehen vermerken („Alle gelesen“ im Postfach)
  router.post("/laeufe/gesehen", (_anfrage, antwort) => {
    dienst.markiereLaufGesehen();
    antwort.json({ gesehen: true });
  });

  router.post("/laeufe/:aufgabeId/gesehen", (anfrage, antwort) => {
    dienst.markiereLaufGesehen(anfrage.params.aufgabeId);
    antwort.json({ gesehen: true });
  });

  router.post("/", async (anfrage, antwort) => {
    antwort.status(201).json(await dienst.legeAn(anfrage.body));
  });

  router.put("/:id", async (anfrage, antwort) => {
    antwort.json(await dienst.aendere(anfrage.params.id, anfrage.body));
  });

  // Pausieren bzw. wieder aktivieren
  router.put("/:id/aktiv", (anfrage, antwort) => {
    antwort.json(dienst.setzeAktiv(anfrage.params.id, anfrage.body?.aktiv === true));
  });

  router.delete("/:id", async (anfrage, antwort) => {
    await dienst.loesche(anfrage.params.id);
    antwort.json({ geloescht: true });
  });

  // „Jetzt ausführen“ – auch bei pausierten Aufgaben
  router.post("/:id/ausfuehren", (anfrage, antwort) => {
    antwort.status(202).json({ aufgabeId: dienst.fuehreAus(anfrage.params.id, "manuell") });
  });

  // Die Läufe für den Feed, neueste zuerst; ?anzahl= für ältere
  router.get("/:id/laeufe", (anfrage, antwort) => {
    const anzahl = Number(anfrage.query.anzahl);
    antwort.json(dienst.laeufe(anfrage.params.id, Number.isInteger(anzahl) && anzahl > 0 ? anzahl : undefined));
  });

  // David sieht die Läufe der Aufgabe an – die beendeten zählen nicht mehr als neu
  router.post("/:id/gesehen", (anfrage, antwort) => {
    dienst.markiereGesehen(anfrage.params.id);
    antwort.json({ gesehen: true });
  });

  router.delete("/laeufe/:aufgabeId", async (anfrage, antwort) => {
    await dienst.loescheLauf(anfrage.params.aufgabeId);
    antwort.json({ geloescht: true });
  });

  return router;
}
