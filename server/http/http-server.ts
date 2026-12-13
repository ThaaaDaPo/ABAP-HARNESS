// Baut den HTTP-Server: Schnittstelle unter /api, darunter die Oberfläche.
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import { createServer as erstelleViteServer } from "vite";
import type { StatusAntwort } from "../../gemeinsam/typen.ts";
import type { ChatDienst } from "../chat/chat-dienst.ts";
import { abonniere, uebersichtKanal } from "../chat/live-verteiler.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import { projektOrdner, type Einstellungen } from "../einstellungen.ts";
import { Fehler } from "../fehler.ts";
import { verbrauchsUebersicht } from "../datenbank/verbrauch.ts";
import { pruefeEinrichtung } from "../einrichtung/pruefungen.ts";
import type { AgentenLaufzeit } from "../laufzeit/laufzeit.ts";
import type { AenderungenDienst } from "../adt/aenderungen-dienst.ts";
import type { SsoAnmeldung } from "../adt/sso-anmeldung.ts";
import { routenAdt } from "./routen-adt.ts";
import { routenOutlook } from "./routen-outlook.ts";
import { routenAgenten } from "./routen-agenten.ts";
import { routenArbeitsordner } from "./routen-arbeitsordner.ts";
import { routenAufgaben } from "./routen-aufgaben.ts";
import { routenInstructions } from "./routen-instructions.ts";
import { routenMcp } from "./routen-mcp.ts";
import { routenPostfach } from "./routen-postfach.ts";
import type { PostfachDienst } from "../postfach/postfach-dienst.ts";
import type { WorkflowDienst } from "../workflows/workflow-dienst.ts";
import { routenLaeufe, routenWorkflows } from "./routen-workflows.ts";
import { routenSprache } from "./routen-sprache.ts";
import type { SprachDienst } from "../sprache/sprach-dienst.ts";
import type { ProjektDienst } from "../projekte/projekt-dienst.ts";
import { routenProjekte } from "./routen-projekte.ts";
import type { GeplantDienst } from "../geplant/geplant-dienst.ts";
import { routenGeplant } from "./routen-geplant.ts";

export async function erstelleHttpServer(
  einstellungen: Einstellungen,
  db: Datenbank,
  laufzeit: AgentenLaufzeit,
  chat: ChatDienst,
  postfach: PostfachDienst,
  adt: { sso: SsoAnmeldung; schluessel: string; aenderungen: AenderungenDienst },
  outlook: { schluessel: string },
  workflows: WorkflowDienst,
  sprache: SprachDienst,
  projekte: ProjektDienst,
  geplant: GeplantDienst,
) {
  const app = express();
  // Groß genug für angehängte Dateien als Base64 (zusammen höchstens 60 MB, siehe dateien/ablage.ts)
  app.use(express.json({ limit: "80mb" }));

  app.get("/api/status", (_anfrage, antwort) => {
    const status: StatusAntwort = { modus: einstellungen.modus, workspaceOrdner: einstellungen.workspaceOrdner };
    antwort.json(status);
  });

  // Modelle zur Auswahl im Chat. Bei Copilot startet das den Client, falls er noch nicht läuft.
  app.get("/api/modelle", async (_anfrage, antwort) => {
    antwort.json(await chat.modelle());
  });

  app.use("/api/aufgaben", routenAufgaben(db, chat, postfach));
  app.use("/api/agenten", routenAgenten(db, chat, einstellungen));
  app.use("/api/instructions", routenInstructions(chat, einstellungen.instructionsOrdner));
  app.use("/api/mcp", routenMcp(chat, einstellungen.workspaceOrdner));
  app.use("/api/adt", routenAdt(db, einstellungen, chat, adt.sso, adt.schluessel, adt.aenderungen));
  app.use("/api/outlook", routenOutlook(db, einstellungen, outlook.schluessel));
  app.use("/api/postfach", routenPostfach(postfach));
  app.use("/api/workflows", routenWorkflows(workflows, einstellungen.workflowOrdner, chat, einstellungen.workspaceOrdner));
  app.use("/api/workflow-laeufe", routenLaeufe(workflows, db));
  app.use("/api/sprache", routenSprache(sprache));
  app.use("/api/arbeitsordner", routenArbeitsordner(db, einstellungen.workspaceOrdner));
  app.use("/api/projekte", routenProjekte(projekte));
  app.use("/api/geplant", routenGeplant(geplant));

  app.get("/api/verbrauch", (_anfrage, antwort) => {
    antwort.json(verbrauchsUebersicht(db));
  });

  // Einrichtung prüfen. ?mcp=starten startet die MCP-Server dabei wirklich (kann dauern).
  app.get("/api/einrichtung", async (anfrage, antwort) => {
    const bericht = await pruefeEinrichtung(einstellungen, db, laufzeit, adt.sso, anfrage.query.mcp === "starten");
    bericht.pruefungen.push(sprache.pruefung());
    antwort.json(bericht);
  });

  // Live-Hinweise für alle Fenster: Aufgaben oder Postfach haben sich geändert
  app.get("/api/uebersicht/live", (_anfrage, antwort) => abonniere(uebersichtKanal, antwort));

  // Fehler aus den Routen als lesbare JSON-Antwort zurückgeben
  app.use("/api", (fehler: unknown, _anfrage: Request, antwort: Response, _weiter: NextFunction) => {
    const status = fehler instanceof Fehler ? fehler.status : 500;
    const meldung = fehler instanceof Error ? fehler.message : String(fehler);
    if (status === 500) console.error(fehler);
    antwort.status(status).json({ meldung });
  });

  // Die Oberfläche liefert Vite aus. So braucht es keinen eigenen Bau-Schritt und nur einen Startbefehl.
  const oberflaecheOrdner = path.join(projektOrdner, "oberflaeche");
  const vite = await erstelleViteServer({
    root: oberflaecheOrdner,
    configFile: path.join(oberflaecheOrdner, "vite.config.ts"),
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);

  return { app, vite };
}
