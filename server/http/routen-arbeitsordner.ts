// HTTP-Schnittstelle zum Aufräumen der Arbeitsordner: Ordner unter <workspace>/aufgaben/, zu denen es
// keine Aufgabe mehr gibt (E-104). Zeigen und löschen – gelöscht wird nur auf Knopfdruck.
import { Router } from "express";
import type { VerwaisteArbeitsordner } from "../../gemeinsam/typen.ts";
import { loescheArbeitsordner, verwaisteOrdner } from "../arbeitsordner/arbeitsordner.ts";
import { holeAlleAufgaben } from "../datenbank/aufgaben.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";

export function routenArbeitsordner(db: Datenbank, workspaceOrdner: string): Router {
  const router = Router();
  const verwaist = () => verwaisteOrdner(workspaceOrdner, new Set(holeAlleAufgaben(db).map((a) => a.id)));
  const antwortVon = (): VerwaisteArbeitsordner => {
    const { ids, bytes } = verwaist();
    return { anzahl: ids.length, bytes };
  };

  router.get("/verwaist", (_anfrage, antwort) => {
    antwort.json(antwortVon());
  });

  // Löscht alle verwaisten Ordner. Was sich nicht löschen ließ (Datei noch offen), steht danach wieder da.
  router.post("/aufraeumen", (_anfrage, antwort) => {
    for (const id of verwaist().ids) loescheArbeitsordner(workspaceOrdner, id);
    antwort.json(antwortVon());
  });

  return router;
}
