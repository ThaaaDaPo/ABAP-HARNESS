// Aufgaben lesen, schreiben und löschen.
import { randomUUID } from "node:crypto";
import type { Aufgabe, AufgabenStatus, ModellWahl, Umgebung } from "../../gemeinsam/typen.ts";
import type { Datenbank } from "./datenbank.ts";

interface AufgabenZeile {
  id: string;
  titel: string;
  status: AufgabenStatus;
  sitzung_id: string | null;
  erstellt_am: string;
  modell: string;
  denkaufwand: string;
  kontext: ModellWahl["kontext"];
  herkunft: Herkunft;
  agent_id: string;
  workflow_lauf: number | null;
  eltern_aufgabe: string | null;
  projekt_id: string | null;
}

/**
 * - chat:     David ist dabei
 * - workflow: Teil eines Workflow-Laufs (Agent, Orchestrator oder beauftragter Agent darin)
 * - auftrag:  ein Agent, den ein Orchestrator im Chat beauftragt hat; gehört zu diesem Chat
 * - geplant:  Lauf einer geplanten Aufgabe – ein Chat, der nur auf deren Seite steht; Freigaben im Postfach
 */
export type Herkunft = "chat" | "workflow" | "auftrag" | "geplant";

export interface AufgabeIntern extends Aufgabe {
  /** Id der Agenten-Sitzung, damit sie nach einem Neustart fortgesetzt werden kann. */
  sitzungId: string | null;
  herkunft: Herkunft;
  /** Nummer des Workflow-Laufs, zu dem die Aufgabe gehört. Null bei Chats. */
  workflowLauf: number | null;
  /** Bei Herkunft "auftrag": der Chat, dessen Orchestrator den Agenten beauftragt hat */
  elternAufgabe: string | null;
}

function ausZeile(zeile: AufgabenZeile): AufgabeIntern {
  return {
    id: zeile.id,
    titel: zeile.titel,
    status: zeile.status,
    sitzungId: zeile.sitzung_id,
    herkunft: zeile.herkunft,
    workflowLauf: zeile.workflow_lauf,
    elternAufgabe: zeile.eltern_aufgabe,
    erstelltAm: zeile.erstellt_am,
    agentId: zeile.agent_id,
    ...(zeile.projekt_id ? { projektId: zeile.projekt_id } : {}),
    modellWahl: { modell: zeile.modell, denkaufwand: zeile.denkaufwand, kontext: zeile.kontext },
  };
}

/** Ohne interne Felder, für die Oberfläche. */
export function oeffentlich(aufgabe: AufgabeIntern): Aufgabe {
  const { sitzungId: _sitzung, herkunft: _herkunft, workflowLauf: _lauf, elternAufgabe: _eltern, ...rest } = aufgabe;
  return rest;
}

/** Ohne `workflowLauf` ein Chat, sonst eine Aufgabe dieses Workflow-Laufs. */
export function legeAufgabeAn(db: Datenbank, titel: string, agentId: string, workflowLauf: number | null = null): AufgabeIntern {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO aufgaben (id, titel, status, sitzung_id, erstellt_am, agent_id, herkunft, workflow_lauf) VALUES (?, ?, 'bereit', NULL, ?, ?, ?, ?)`,
  ).run(id, titel, new Date().toISOString(), agentId, workflowLauf === null ? "chat" : "workflow", workflowLauf);
  return holeAufgabe(db, id)!;
}

/** Lauf einer geplanten Aufgabe. Er erscheint nicht in der Chat-Liste, nur auf der Seite „Geplante Aufgaben“. */
export function legeGeplantenLaufAn(db: Datenbank, titel: string, agentId: string, wahl: ModellWahl): AufgabeIntern {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO aufgaben (id, titel, status, sitzung_id, erstellt_am, agent_id, herkunft, modell, denkaufwand, kontext)
     VALUES (?, ?, 'bereit', NULL, ?, ?, 'geplant', ?, ?, ?)`,
  ).run(id, titel, new Date().toISOString(), agentId, wahl.modell, wahl.denkaufwand, wahl.kontext);
  return holeAufgabe(db, id)!;
}

/** Der Chat gehört zum Projekt (nur beim Anlegen im Projekt) */
export function setzeProjekt(db: Datenbank, id: string, projektId: string): void {
  db.prepare(`UPDATE aufgaben SET projekt_id = ? WHERE id = ?`).run(projektId, id);
}

/**
 * Das Projekt, in dem die Aufgabe arbeitet: beim Chat sein eigenes, bei Unter-Chats das ihres Chats, bei
 * Aufgaben eines Workflows das des Chats, aus dem der Workflow gestartet wurde. Null außerhalb von Projekten.
 */
export function projektDerAufgabe(db: Datenbank, id: string): string | null {
  const gesehen = new Set<string>();
  for (let aufgabe = holeAufgabe(db, id); aufgabe && !gesehen.has(aufgabe.id); ) {
    gesehen.add(aufgabe.id);
    if (aufgabe.projektId) return aufgabe.projektId;
    let weiter = aufgabe.elternAufgabe;
    if (!weiter && aufgabe.workflowLauf !== null) {
      const lauf = db.prepare(`SELECT chat_aufgabe_id AS chat FROM workflow_laeufe WHERE nr = ?`).get(aufgabe.workflowLauf) as { chat: string | null } | undefined;
      weiter = lauf?.chat ?? null;
    }
    aufgabe = weiter ? holeAufgabe(db, weiter) : null;
  }
  return null;
}

/**
 * Welche Regeln für die Aufgabe gelten (E-168): „hintergrund“ in geplanten Aufgaben und Workflows – auch für
 * Agenten, die dort beauftragt werden –, sonst „chat“ (auch Agenten, die ein Chat beauftragt).
 */
export function umgebungDer(db: Datenbank, id: string): Umgebung {
  const gesehen = new Set<string>();
  for (let aufgabe = holeAufgabe(db, id); aufgabe && !gesehen.has(aufgabe.id); ) {
    gesehen.add(aufgabe.id);
    if (aufgabe.workflowLauf !== null || aufgabe.herkunft === "geplant" || aufgabe.herkunft === "workflow") return "hintergrund";
    if (aufgabe.herkunft !== "auftrag" || !aufgabe.elternAufgabe) return "chat";
    aufgabe = holeAufgabe(db, aufgabe.elternAufgabe);
  }
  return "chat";
}

/** Die Chats eines Projekts (ohne Unter-Chats) */
export function chatsDesProjekts(db: Datenbank, projektId: string): AufgabeIntern[] {
  const zeilen = db.prepare(`SELECT * FROM aufgaben WHERE projekt_id = ? ORDER BY erstellt_am DESC`).all(projektId) as unknown as AufgabenZeile[];
  return zeilen.map(ausZeile);
}

/** Aufgabe für einen Agenten, den ein Orchestrator im Chat beauftragt. Sie erscheint nicht in der Chat-Liste. */
export function legeAuftragAn(db: Datenbank, titel: string, agentId: string, chatId: string): AufgabeIntern {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO aufgaben (id, titel, status, sitzung_id, erstellt_am, agent_id, herkunft, eltern_aufgabe) VALUES (?, ?, 'bereit', NULL, ?, ?, 'auftrag', ?)`,
  ).run(id, titel, new Date().toISOString(), agentId, chatId);
  return holeAufgabe(db, id)!;
}

/** Die Aufträge eines Chats (Herkunft "auftrag"), neueste zuerst. */
export function holeAuftraegeDesChats(db: Datenbank, chatId: string): AufgabeIntern[] {
  const zeilen = db.prepare(`SELECT * FROM aufgaben WHERE eltern_aufgabe = ? ORDER BY erstellt_am DESC`).all(chatId) as unknown as AufgabenZeile[];
  return zeilen.map(ausZeile);
}

/** Die Aufgabe des Laufs entsteht vor dem Lauf und bekommt seine Nummer danach. */
export function setzeWorkflowLauf(db: Datenbank, id: string, laufNr: number): void {
  db.prepare(`UPDATE aufgaben SET workflow_lauf = ?, herkunft = 'workflow' WHERE id = ?`).run(laufNr, id);
}

export function holeAufgabe(db: Datenbank, id: string): AufgabeIntern | null {
  const zeile = db.prepare(`SELECT * FROM aufgaben WHERE id = ?`).get(id) as AufgabenZeile | undefined;
  return zeile ? ausZeile(zeile) : null;
}

export function holeAlleAufgaben(db: Datenbank): AufgabeIntern[] {
  const zeilen = db.prepare(`SELECT * FROM aufgaben ORDER BY erstellt_am DESC`).all() as unknown as AufgabenZeile[];
  return zeilen.map(ausZeile);
}

/** Nur die Chats, neueste zuerst – Aufgaben von Workflows stehen in der Lauf-Ansicht. */
export function holeChats(db: Datenbank): AufgabeIntern[] {
  return holeAlleAufgaben(db).filter((a) => a.herkunft === "chat");
}

/**
 * Für die Seitenleiste: die Chats und darunter ihre Unter-Chats (beauftragte Agenten), neueste zuerst.
 * Ein Unter-Chat hängt an dem, der ihn zuerst beauftragt hat – bei verschachtelten Aufträgen also am
 * beauftragten Orchestrator, sonst am Chat. Das steht im auftrag_start des Auftraggebers.
 */
export function holeChatsMitUnterChats(db: Datenbank): Aufgabe[] {
  const zeilen = db
    .prepare(`SELECT json_extract(daten, '$.aufgabeId') AS kind, aufgabe_id AS eltern FROM ereignisse WHERE art = 'auftrag_start' ORDER BY nr`)
    .all() as { kind: string; eltern: string }[];
  const auftraggeber = new Map<string, string>();
  for (const z of zeilen) if (!auftraggeber.has(z.kind)) auftraggeber.set(z.kind, z.eltern);

  // Ohne Läufe geplanter Aufgaben und die Agenten, die darin beauftragt wurden – die zeigt deren Seite
  const herkunft = new Map(holeAlleAufgaben(db).map((a) => [a.id, a.herkunft]));
  const alle = holeAlleAufgaben(db).filter(
    (a) => a.herkunft === "chat" || (a.herkunft === "auftrag" && herkunft.get(a.elternAufgabe ?? "") !== "geplant"),
  );
  const ids = new Set(alle.map((a) => a.id));
  const projektVon = new Map(alle.map((a) => [a.id, a.projektId]));
  return alle.map((a) => {
    if (a.herkunft !== "auftrag") return oeffentlich(a);
    const von = auftraggeber.get(a.id);
    // Fehlt der Auftraggeber (gelöscht), hängt der Unter-Chat direkt am Chat
    const auftraggeberId = von && von !== a.id && ids.has(von) ? von : (a.elternAufgabe ?? undefined);
    // Unter-Chats stehen im Projekt ihres Chats
    const projektId = a.elternAufgabe ? projektVon.get(a.elternAufgabe) : undefined;
    return { ...oeffentlich(a), ...(auftraggeberId ? { auftraggeberId } : {}), ...(projektId ? { projektId } : {}) };
  });
}

/**
 * Unberührte Chats – ohne Nachricht, noch ohne Titel, und sie warten auf nichts. Die räumt „Neuer Chat“ weg.
 * Ein Chat, in dem David nur mit dem Sprachassistenten gesprochen hat, hat einen Titel und bleibt.
 */
export function holeLeereAufgaben(db: Datenbank): string[] {
  const zeilen = db
    .prepare(
      `SELECT a.id FROM aufgaben a
       WHERE a.status = 'bereit' AND a.herkunft = 'chat' AND a.titel = 'Neuer Chat'
         AND NOT EXISTS (SELECT 1 FROM ereignisse e WHERE e.aufgabe_id = a.id)
         AND NOT EXISTS (SELECT 1 FROM warteschlange w WHERE w.aufgabe_id = a.id)`,
    )
    .all() as { id: string }[];
  return zeilen.map((z) => z.id);
}

export function setzeStatus(db: Datenbank, id: string, status: AufgabenStatus): void {
  db.prepare(`UPDATE aufgaben SET status = ? WHERE id = ?`).run(status, id);
}

export function setzeTitel(db: Datenbank, id: string, titel: string): void {
  db.prepare(`UPDATE aufgaben SET titel = ? WHERE id = ?`).run(titel, id);
}

/** Merkt sich einen Hinweis, den der Agent mit der nächsten Nachricht bekommt. */
export function merkeHinweisFuerAgent(db: Datenbank, id: string, hinweis: string): void {
  db.prepare(`UPDATE aufgaben SET hinweis_fuer_agent = ltrim(hinweis_fuer_agent || char(10) || ?, char(10)) WHERE id = ?`).run(hinweis, id);
}

/** Gibt die gemerkten Hinweise zurück und leert sie. */
export function nimmHinweiseFuerAgent(db: Datenbank, id: string): string {
  const zeile = db.prepare(`SELECT hinweis_fuer_agent AS hinweis FROM aufgaben WHERE id = ?`).get(id) as { hinweis: string } | undefined;
  if (zeile?.hinweis) db.prepare(`UPDATE aufgaben SET hinweis_fuer_agent = '' WHERE id = ?`).run(id);
  return zeile?.hinweis ?? "";
}

export function setzeSitzungId(db: Datenbank, id: string, sitzungId: string): void {
  db.prepare(`UPDATE aufgaben SET sitzung_id = ? WHERE id = ?`).run(sitzungId, id);
}

export function setzeModellWahl(db: Datenbank, id: string, wahl: ModellWahl): void {
  db.prepare(`UPDATE aufgaben SET modell = ?, denkaufwand = ?, kontext = ? WHERE id = ?`).run(
    wahl.modell,
    wahl.denkaufwand,
    wahl.kontext,
    id,
  );
}

export function setzeAgent(db: Datenbank, id: string, agentId: string): void {
  db.prepare(`UPDATE aufgaben SET agent_id = ? WHERE id = ?`).run(agentId, id);
}

/** Löscht die Aufgabe mit Verlauf, Postfach-Einträgen, Warteschlange und Dateiständen. */
export function loescheAufgabe(db: Datenbank, id: string): void {
  for (const tabelle of ["ereignisse", "postfach", "warteschlange", "datei_staende"]) {
    db.prepare(`DELETE FROM ${tabelle} WHERE aufgabe_id = ?`).run(id);
  }
  db.prepare(`DELETE FROM aufgaben WHERE id = ?`).run(id);
}
