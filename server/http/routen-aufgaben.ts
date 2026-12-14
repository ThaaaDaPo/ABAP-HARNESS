// HTTP-Schnittstelle für Aufgaben (Chats).
import { Router } from "express";
import type { AufgabeMitVerlauf } from "../../gemeinsam/typen.ts";
import type { ChatAblauf } from "../../gemeinsam/ablauf.ts";
import { ablaufDesChats } from "../ablauf/chat-ablauf.ts";
import type { ChatDienst } from "../chat/chat-dienst.ts";
import type { PostfachDienst } from "../postfach/postfach-dienst.ts";
import { abonniere } from "../chat/live-verteiler.ts";
import * as aufgaben from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";
import { summeDerAufgabe } from "../datenbank/verbrauch.ts";
import { abgelegteDatei, entpacke } from "../dateien/ablage.ts";
import { dateiImArbeitsordner, holeDateiStaende, holeDateiVergleich } from "../dateien/datei-staende.ts";
import { Fehler } from "../fehler.ts";

export function routenAufgaben(db: Datenbank, chat: ChatDienst, postfach: PostfachDienst): Router {
  const router = Router();

  // Alle Chats mit ihren Unter-Chats (beauftragte Agenten), neueste zuerst. Aufgaben von Workflows zeigt die Lauf-Ansicht.
  router.get("/", (_anfrage, antwort) => {
    antwort.json(aufgaben.holeChatsMitUnterChats(db));
  });

  // Neue Aufgabe anlegen (leere Chats werden dabei weggeräumt). Ohne Angabe: Standard-Agent.
  // Mit projektId gehört der Chat zum Projekt und erscheint nur dort.
  router.post("/", async (anfrage, antwort) => {
    const agentId = anfrage.body?.agentId ? String(anfrage.body.agentId) : undefined;
    const projektId = anfrage.body?.projektId ? String(anfrage.body.projektId) : null;
    antwort.status(201).json(aufgaben.oeffentlich(await chat.neueAufgabe(agentId, projektId)));
  });

  // Chat löschen, mit Verlauf und Postfach-Einträgen
  router.delete("/:id", async (anfrage, antwort) => {
    await chat.loescheAufgabe(anfrage.params.id);
    antwort.json({ geloescht: true });
  });

  // Modell, Thinking Effort und Kontext des Chats
  router.put("/:id/modell", async (anfrage, antwort) => {
    const roh = anfrage.body ?? {};
    const wahl = {
      modell: String(roh.modell ?? ""),
      denkaufwand: String(roh.denkaufwand ?? ""),
      kontext: roh.kontext === "lang" ? ("lang" as const) : ("standard" as const),
    };
    antwort.json(aufgaben.oeffentlich(await chat.setzeModellWahl(anfrage.params.id, wahl)));
  });

  // Agent des Chats wechseln (E-56) – gilt ab der nächsten Nachricht
  router.put("/:id/agent", (anfrage, antwort) => {
    antwort.json(aufgaben.oeffentlich(chat.setzeAgent(anfrage.params.id, String(anfrage.body?.agentId ?? ""))));
  });

  // Eine Aufgabe mit ihrem bisherigen Verlauf
  router.get("/:id", (anfrage, antwort) => {
    const aufgabe = aufgaben.holeAufgabe(db, anfrage.params.id);
    if (!aufgabe) {
      antwort.status(404).json({ meldung: "Aufgabe nicht gefunden" });
      return;
    }
    const ergebnis: AufgabeMitVerlauf = {
      // Unter-Chats nennen ihren Chat – Läufe geplanter Aufgaben öffnen sie außerhalb der Chat-Liste
      aufgabe: { ...aufgaben.oeffentlich(aufgabe), ...(aufgabe.herkunft === "auftrag" && aufgabe.elternAufgabe ? { auftraggeberId: aufgabe.elternAufgabe } : {}) },
      ereignisse: holeEreignisse(db, aufgabe.id),
      postfach: postfach.fuerAufgabe(aufgabe.id),
      verbrauch: summeDerAufgabe(db, aufgabe.id),
      live: chat.liveStand(aufgabe.id),
      kontext: chat.kontextStand(aufgabe.id),
    };
    antwort.json(ergebnis);
  });

  // Was der Chat bisher verbraucht hat (zum Neuladen nach einem Lauf)
  router.get("/:id/verbrauch", (anfrage, antwort) => {
    antwort.json(summeDerAufgabe(db, anfrage.params.id));
  });

  // Vorschläge und Rückfragen des Chats (zum Neuladen nach Änderungen)
  router.get("/:id/postfach", (anfrage, antwort) => {
    antwort.json(postfach.fuerAufgabe(anfrage.params.id));
  });

  // Nachricht an den Agenten, ggf. mit Dateien (Base64). Die Dateien landen im Arbeitsordner des Chats.
  router.post("/:id/nachrichten", async (anfrage, antwort) => {
    const text = String(anfrage.body?.text ?? "").trim();
    const dateien = entpacke(anfrage.body?.dateien);
    if (!text && dateien.length === 0) {
      antwort.status(400).json({ meldung: "Die Nachricht ist leer" });
      return;
    }
    const abgelegt = dateien.length > 0 ? await chat.legeDateienAb(anfrage.params.id, dateien) : [];
    chat.nimmNachrichtAn(anfrage.params.id, text, abgelegt);
    antwort.status(202).json({ angenommen: true });
  });

  // Eine angehängte Datei herunterladen (nur aus eingaben/ im Arbeitsordner der Aufgabe)
  router.get("/:id/datei", (anfrage, antwort) => {
    if (!aufgaben.holeAufgabe(db, anfrage.params.id)) throw new Fehler(404, "Aufgabe nicht gefunden");
    antwort.download(abgelegteDatei(chat.arbeitsordner(anfrage.params.id), String(anfrage.query.pfad ?? "")));
  });

  // Eine Datei aus dem Arbeitsordner herunterladen – bereitgestellt oder vom Agenten geändert (Spalte rechts im Chat)
  router.get("/:id/arbeitsdatei", (anfrage, antwort) => {
    if (!aufgaben.holeAufgabe(db, anfrage.params.id)) throw new Fehler(404, "Aufgabe nicht gefunden");
    antwort.download(dateiImArbeitsordner(chat.arbeitsordner(anfrage.params.id), String(anfrage.query.pfad ?? "")));
  });

  // Dateien, die der Agent in diesem Chat angelegt oder geändert hat, und Vorher/Nachher einer davon
  router.get("/:id/dateistaende", (anfrage, antwort) => {
    if (!aufgaben.holeAufgabe(db, anfrage.params.id)) throw new Fehler(404, "Aufgabe nicht gefunden");
    antwort.json(holeDateiStaende(db, anfrage.params.id, chat.arbeitsordner(anfrage.params.id)));
  });
  router.get("/:id/dateivergleich", (anfrage, antwort) => {
    if (!aufgaben.holeAufgabe(db, anfrage.params.id)) throw new Fehler(404, "Aufgabe nicht gefunden");
    antwort.json(holeDateiVergleich(db, anfrage.params.id, chat.arbeitsordner(anfrage.params.id), String(anfrage.query.pfad ?? "")));
  });

  // Aufträge eines Orchestrators in diesem Chat als Ablauf-Baum (V-36), je Kennung aus auftrag_start
  router.get("/:id/ablauf", (anfrage, antwort) => {
    const ergebnis: ChatAblauf = ablaufDesChats(db, anfrage.params.id, (id) => chat.istBeschaeftigt(id));
    antwort.json(ergebnis);
  });

  // Agent anhalten – auch einen einzelnen beauftragten Agenten (der Orchestrator macht weiter)
  router.post("/:id/abbrechen", async (anfrage, antwort) => {
    await chat.brecheAb(anfrage.params.id);
    antwort.json({ abgebrochen: true });
  });

  // Live-Ereignisse (Server-Sent Events)
  router.get("/:id/live", (anfrage, antwort) => {
    abonniere(anfrage.params.id, antwort);
  });

  return router;
}
