// HTTP-Schnittstelle für Vorschläge und Rückfragen. Die Aktionen gelten für Einträge aus Chats wie aus
// Workflows; die Liste unter GET / (Postfach-Seite) enthält nur die aus Workflows und geplanten Aufgaben (E-52),
// jeweils mit ihrem Kontext (server/postfach/kontext.ts).
// Jede Aktion liefert diese Liste zurück; der Chat lädt seine Einträge selbst neu.
import { Router, type Response } from "express";
import { Fehler } from "../fehler.ts";
import type { PostfachDienst } from "../postfach/postfach-dienst.ts";

export function routenPostfach(dienst: PostfachDienst): Router {
  const router = Router();
  const liste = (antwort: Response) => antwort.json(dienst.fuerWorkflows());
  const nummer = (roh: string) => {
    const nr = Number(roh);
    if (!Number.isInteger(nr)) throw new Fehler(400, "Ungültige Nummer");
    return nr;
  };

  router.get("/", (_anfrage, antwort) => liste(antwort));

  // Für den Zähler in der Navigation
  router.get("/anzahl-offen", (_anfrage, antwort) => {
    antwort.json({ anzahl: dienst.anzahlOffen() });
  });

  // „Alle gelesen“ bei den Meldungen
  router.post("/meldungen/gelesen", (_anfrage, antwort) => {
    dienst.alleMeldungenGelesen();
    liste(antwort);
  });

  // Freigeben führt den Aufruf aus und kann daher etwas dauern (z. B. SAP-Cookie holen).
  router.post("/:nr/freigeben", async (anfrage, antwort) => {
    await dienst.freigeben(nummer(anfrage.params.nr));
    liste(antwort);
  });

  router.post("/:nr/verwerfen", (anfrage, antwort) => {
    dienst.verwerfen(nummer(anfrage.params.nr));
    liste(antwort);
  });

  router.post("/:nr/zur-kenntnis", (anfrage, antwort) => {
    dienst.zurKenntnis(nummer(anfrage.params.nr));
    liste(antwort);
  });

  // Antwort, Änderungswunsch oder Rückmeldung – geht an den Agenten
  router.post("/:nr/antworten", (anfrage, antwort) => {
    const text = String(anfrage.body?.text ?? "").trim();
    if (!text) throw new Fehler(400, "Die Antwort ist leer");
    dienst.antworten(nummer(anfrage.params.nr), text);
    liste(antwort);
  });

  return router;
}
