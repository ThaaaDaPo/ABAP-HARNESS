// Welche Regeln für eine Aufgabe gelten (E-168): Chat oder geplante Aufgabe/Workflow („hintergrund“). npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { legeAufgabeAn, legeAuftragAn, legeGeplantenLaufAn, umgebungDer } from "./aufgaben.ts";
import { oeffneDatenbank } from "./datenbank.ts";

test("Chat und dort beauftragte Agenten: Chat; geplante Aufgaben, Workflows und dort beauftragte: Hintergrund", () => {
  const db = oeffneDatenbank(fs.mkdtempSync(path.join(os.tmpdir(), "harness-umgebung-")));
  const wahl = { modell: "", denkaufwand: "", kontext: "standard" as const };
  const chat = legeAufgabeAn(db, "Chat", "standard");
  const geplant = legeGeplantenLaufAn(db, "Lauf", "standard", wahl);
  const workflow = legeAufgabeAn(db, "Baustein", "standard", 7);

  assert.equal(umgebungDer(db, chat.id), "chat");
  assert.equal(umgebungDer(db, legeAuftragAn(db, "Unter", "standard", chat.id).id), "chat");
  assert.equal(umgebungDer(db, geplant.id), "hintergrund");
  assert.equal(umgebungDer(db, workflow.id), "hintergrund");
  // Auch über mehrere Stufen beauftragt
  const unter = legeAuftragAn(db, "Unter", "standard", geplant.id);
  assert.equal(umgebungDer(db, legeAuftragAn(db, "Unter-Unter", "standard", unter.id).id), "hintergrund");
  assert.equal(umgebungDer(db, legeAuftragAn(db, "Unter", "standard", workflow.id).id), "hintergrund");
  // Unbekannt: Chat
  assert.equal(umgebungDer(db, "gibt-es-nicht"), "chat");
});
