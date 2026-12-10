// HTTP-Schnittstelle für Projekte: anlegen, ändern, löschen; Gedächtnis-Dateien und Quellen.
// Die Chats eines Projekts legt POST /api/aufgaben mit projektId an.
import { Router } from "express";
import { entpacke } from "../dateien/ablage.ts";
import type { ProjektDienst } from "../projekte/projekt-dienst.ts";
import { werkzeugBeschreibungen } from "../projekte/projekt-werkzeuge.ts";

export function routenProjekte(projekte: ProjektDienst): Router {
  const router = Router();

  router.get("/", (_anfrage, antwort) => {
    antwort.json(projekte.alle());
  });

  // Anlegen mit Name, Beschreibung, Instructions – Dateien kommen danach über /:id/quellen
  router.post("/", (anfrage, antwort) => {
    antwort.status(201).json(projekte.legeAn(projekte.pruefe(anfrage.body)));
  });

  // Die Projekt-Werkzeuge, wie das Modell sie bekommt – für die Agenten-Seite
  router.get("/werkzeuge", (_anfrage, antwort) => {
    antwort.json(werkzeugBeschreibungen());
  });

  router.get("/:id", (anfrage, antwort) => {
    antwort.json(projekte.ansicht(anfrage.params.id));
  });

  router.put("/:id", async (anfrage, antwort) => {
    antwort.json(await projekte.aendere(anfrage.params.id, projekte.pruefe(anfrage.body)));
  });

  router.delete("/:id", async (anfrage, antwort) => {
    await projekte.loesche(anfrage.params.id);
    antwort.json({ geloescht: true });
  });

  // Text einer Datei (Gedächtnis oder ausgelesene Quelle)
  router.get("/:id/datei", (anfrage, antwort) => {
    antwort.json({ text: projekte.leseDatei(anfrage.params.id, String(anfrage.query.pfad ?? "")) });
  });

  // Die Datei selbst herunterladen (z. B. eine Word-Quelle)
  router.get("/:id/datei/herunterladen", (anfrage, antwort) => {
    antwort.download(projekte.pfadZumHerunterladen(anfrage.params.id, String(anfrage.query.pfad ?? "")));
  });

  // Gedächtnis-Datei schreiben (anlegen oder ändern)
  router.put("/:id/datei", (anfrage, antwort) => {
    projekte.schreibeDatei(anfrage.params.id, String(anfrage.body?.pfad ?? ""), String(anfrage.body?.inhalt ?? ""));
    antwort.json({ gespeichert: true });
  });

  router.delete("/:id/datei", (anfrage, antwort) => {
    projekte.loescheDatei(anfrage.params.id, String(anfrage.query.pfad ?? ""));
    antwort.json({ geloescht: true });
  });

  // Quellen hochladen (Base64 wie im Chat); Text aus Word, Excel … liest die App aus
  router.post("/:id/quellen", async (anfrage, antwort) => {
    const abgelegt = await projekte.legeQuellenAb(anfrage.params.id, entpacke(anfrage.body?.dateien));
    antwort.status(201).json(abgelegt.map((a) => a.datei));
  });

  return router;
}
