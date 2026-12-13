// HTTP-Schnittstelle für MCP-Server. Eingetragen werden sie in mcp.json (Editor auf der MCP-Seite oder
// von Hand); die Regeln je Tool stehen beim Agenten (routen-agenten.ts). Jede Änderung meldet der
// Chat-Dienst weiter, damit offene Sitzungen die neuen Server bekommen.
import { Router } from "express";
import type { ChatDienst } from "../chat/chat-dienst.ts";
import type { Datenbank } from "../datenbank/datenbank.ts";
import * as mcp from "../mcp/mcp-dienst.ts";
import { dateiGeaendert } from "../mcp/server-liste.ts";

export function routenMcp(db: Datenbank, chat: ChatDienst, workspaceOrdner: string): Router {
  const router = Router();

  // Nach jeder Änderung bekommt die Oberfläche den vollständigen, aktuellen Stand zurück.
  async function fertig(antwort: { json: (daten: unknown) => void }) {
    await chat.konfigurationGeaendert();
    antwort.json(mcp.holeUebersicht(db));
  }

  // Wurde mcp.json außerhalb der App geändert, gilt die neue Fassung, sobald jemand die Seite öffnet.
  router.get("/", async (_anfrage, antwort) => {
    if (!dateiGeaendert()) return void antwort.json(mcp.holeUebersicht(db));
    await mcp.ladeNeu(workspaceOrdner);
    await fertig(antwort);
  });

  // Text aus dem Editor speichern. Neue und geänderte Server werden gleich ausgelesen; benutzen darf sie
  // ein Agent erst, wenn er sie auf der Agenten-Seite angehakt hat.
  router.put("/datei", async (anfrage, antwort) => {
    await mcp.speichere(String(anfrage.body?.text ?? ""), workspaceOrdner);
    await fertig(antwort);
  });

  // Datei von der Platte neu einlesen
  router.post("/neu-einlesen", async (_anfrage, antwort) => {
    await mcp.ladeNeu(workspaceOrdner);
    await fertig(antwort);
  });

  // Tools neu auslesen (startet den Server kurz)
  router.post("/:schluessel/tools-lesen", async (anfrage, antwort) => {
    await mcp.leseTools(anfrage.params.schluessel, workspaceOrdner);
    await fertig(antwort);
  });

  return router;
}
