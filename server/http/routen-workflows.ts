// HTTP-Schnittstelle für Workflows (Dateien im Workflow-Ordner) und ihre Läufe.
import { Router } from "express";
import { pruefeWorkflow } from "../../gemeinsam/workflow/pruefen.ts";
import type { ErgebnisAbschnitt, LaufMitSchritten } from "../../gemeinsam/workflow/typen.ts";
import { ablaufDesLaufs } from "../ablauf/lauf-ablauf.ts";
import type { ChatDienst } from "../chat/chat-dienst.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { holeEintraegeDesLaufs } from "../datenbank/postfach.ts";
import * as laeufe from "../datenbank/workflow-laeufe.ts";
import { Fehler } from "../fehler.ts";
import { bereiteDateiEingabenVor } from "../workflows/eingabe-dateien.ts";
import type { WorkflowDienst } from "../workflows/workflow-dienst.ts";
import * as ordner from "../workflows/workflow-ordner.ts";

const nummer = (roh: string) => {
  const nr = Number(roh);
  if (!Number.isInteger(nr)) throw new Fehler(400, "Ungültige Nummer");
  return nr;
};

export function routenWorkflows(dienst: WorkflowDienst, workflowOrdner: string, chat: ChatDienst, workspaceOrdner: string): Router {
  const router = Router();

  // Alle Workflows mit Prüfergebnis, zugeordneten Agenten und letztem Lauf
  router.get("/", (_anfrage, antwort) => {
    antwort.json({ ordner: workflowOrdner, workflows: dienst.liste() });
  });

  // Was der Builder kennen muss: die Agenten
  router.get("/umgebung", (_anfrage, antwort) => {
    antwort.json(dienst.umgebung());
  });

  // Prüfung eines (auch ungespeicherten) Stands – dieselbe Prüfung wie vor jedem Lauf
  router.post("/pruefen", (anfrage, antwort) => {
    const definition = ordner.alsDefinition(anfrage.body);
    antwort.json(pruefeWorkflow(definition, dienst.umgebung()));
  });

  // Neuer Workflow aus einem Namen (optional als Kopie eines anderen); die Kennung entsteht daraus
  router.post("/", (anfrage, antwort) => {
    const name = String(anfrage.body?.name ?? "").trim();
    if (!name) throw new Fehler(400, "Bitte einen Namen angeben.");
    const kopieVon = anfrage.body?.kopieVon ? ordner.leseWorkflow(workflowOrdner, String(anfrage.body.kopieVon)) : undefined;
    antwort.status(201).json({ id: ordner.legeNeuenAn(workflowOrdner, name, kopieVon) });
  });

  router.get("/:id", (anfrage, antwort) => {
    antwort.json(ordner.leseWorkflow(workflowOrdner, anfrage.params.id));
  });

  // Speichern geht auch halbfertig; ein laufender Lauf arbeitet mit dem Stand, mit dem er gestartet ist.
  router.put("/:id", async (anfrage, antwort) => {
    if (!ordner.gibtEs(workflowOrdner, anfrage.params.id)) throw new Fehler(404, `Den Workflow ${anfrage.params.id} gibt es nicht.`);
    const definition = ordner.speichereWorkflow(workflowOrdner, anfrage.params.id, anfrage.body);
    // Beschreibung und Eingaben stehen in der Tool-Beschreibung der Agenten – Sitzungen neu aufbauen.
    await chat.konfigurationGeaendert();
    dienst.geaendert();
    antwort.json(definition);
  });

  // Löschen geht auch bei Dateien aus früheren Versionen (dafür sind sie in der Liste)
  router.delete("/:id", async (anfrage, antwort) => {
    ordner.loescheWorkflow(workflowOrdner, anfrage.params.id);
    await chat.konfigurationGeaendert();
    dienst.geaendert();
    antwort.json({ geloescht: true });
  });

  // Manuell starten, auf Wunsch als Probelauf. Antwort: der neue Lauf
  // Datei-Eingaben kommen als Base64 und werden vorher abgelegt und ausgelesen (eingabe-dateien.ts).
  router.post("/:id/starten", async (anfrage, antwort) => {
    const eingaben = await bereiteDateiEingabenVor(anfrage.body?.eingaben ?? {}, workspaceOrdner);
    const lauf = dienst.starteLauf(anfrage.params.id, eingaben, { ausloeser: "manuell", probelauf: anfrage.body?.probelauf === true });
    antwort.status(201).json(laeufe.oeffentlich(lauf));
  });

  router.get("/:id/laeufe", (anfrage, antwort) => {
    antwort.json(laeufe.holeLaeufe(dienst.db, anfrage.params.id).map(laeufe.oeffentlich));
  });

  return router;
}

export function routenLaeufe(dienst: WorkflowDienst, db: Datenbank): Router {
  const router = Router();

  // Die letzten Läufe aller Workflows
  router.get("/", (_anfrage, antwort) => {
    antwort.json(laeufe.holeLaeufe(db).map(laeufe.oeffentlich));
  });

  // Zähler in der Navigation: Läufe, die auf David warten oder unterbrochen sind
  router.get("/anzahl-offen", (_anfrage, antwort) => {
    antwort.json({ anzahl: laeufe.zaehleLaeufeMitHandlungsbedarf(db) });
  });

  router.get("/:nr", (anfrage, antwort) => {
    const lauf = laeufe.holeLauf(db, nummer(anfrage.params.nr));
    if (!lauf) throw new Fehler(404, "Lauf nicht gefunden");
    const ergebnis: LaufMitSchritten = {
      lauf: laeufe.oeffentlich(lauf),
      definition: lauf.definition,
      schritte: laeufe.holeSchritte(db, lauf.nr),
      postfach: holeEintraegeDesLaufs(db, lauf.nr),
      ablauf: ablaufDesLaufs(db, lauf.nr),
    };
    antwort.json(ergebnis);
  });

  // Eine Datei aus dem Ergebnis (Output „Datei“) herunterladen; :index ist der Abschnitt
  router.get("/:nr/dateien/:index", (anfrage, antwort) => {
    const lauf = laeufe.holeLauf(db, nummer(anfrage.params.nr));
    const abschnitt = Array.isArray(lauf?.ergebnis) ? (lauf.ergebnis as ErgebnisAbschnitt[])[nummer(anfrage.params.index)] : undefined;
    if (!lauf?.definition || abschnitt?.darstellung !== "datei") throw new Fehler(404, "Datei nicht gefunden");
    antwort.setHeader("Content-Type", `${abschnitt.mime}; charset=utf-8`);
    antwort.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(abschnitt.dateiname)}`);
    antwort.send(abschnitt.inhalt);
  });

  // Abbrechen: laufende Läufe anhalten; unterbrochene oder fehlgeschlagene endgültig beenden
  router.post("/:nr/abbrechen", (anfrage, antwort) => {
    dienst.abbrechen(nummer(anfrage.params.nr));
    antwort.json({ abgebrochen: true });
  });

  // Einen Baustein, ein Element oder einen Auftrag anhalten (V-37); body: { schluessel }
  router.post("/:nr/schritte/abbrechen", (anfrage, antwort) => {
    const schluessel = String(anfrage.body?.schluessel ?? "");
    if (!schluessel) throw new Fehler(400, "Welcher Schritt? (schluessel fehlt)");
    dienst.brecheSchrittAb(nummer(anfrage.params.nr), schluessel);
    antwort.json({ abgebrochen: true });
  });

  router.post("/:nr/fortsetzen", (anfrage, antwort) => {
    antwort.json(laeufe.oeffentlich(dienst.fortsetzen(nummer(anfrage.params.nr))));
  });

  // Fehlgeschlagene Elemente eines Stapels neu ausführen (und alles dahinter)
  router.post("/:nr/wiederholen", (anfrage, antwort) => {
    antwort.json(laeufe.oeffentlich(dienst.wiederholeFehlgeschlagene(nummer(anfrage.params.nr))));
  });

  return router;
}
