// Prüft, wie Copilot-Ereignisse zu Ereignissen der App werden – hier das Denken und die Absicht,
// die der Chat als „aktuelle Aktion“ und im Prozess zeigt (E-107). Läuft ohne Copilot: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionEvent } from "@github/copilot-sdk";
import { uebersetze } from "./ereignisse-uebersetzen.ts";

/** Nur die Felder, die die Übersetzung liest – der Rest eines echten Ereignisses ist hier egal */
const ereignis = (type: string, data: Record<string, unknown>, agentId?: string) => ({ type, data, agentId, id: "e", timestamp: "", parentId: null }) as unknown as SessionEvent;

test("Denken: live Stück für Stück, am Ende der ganze Gedanke; Unteragenten und Leeres fallen weg", () => {
  assert.deepEqual(uebersetze(ereignis("assistant.reasoning_delta", { reasoningId: "r", deltaContent: "Ich prüfe " })), [{ art: "agent_denkt", textTeil: "Ich prüfe " }]);
  assert.deepEqual(uebersetze(ereignis("assistant.reasoning", { reasoningId: "r", content: "Ich prüfe zuerst die Klasse." })), [
    { art: "gedanke", text: "Ich prüfe zuerst die Klasse." },
  ]);
  assert.deepEqual(uebersetze(ereignis("assistant.reasoning_delta", { reasoningId: "r", deltaContent: "x" }, "unteragent")), []);
  assert.deepEqual(uebersetze(ereignis("assistant.reasoning", { reasoningId: "r", content: "  " })), []);
});

test("Absicht: kurzer Satz für die aktuelle Aktion", () => {
  assert.deepEqual(uebersetze(ereignis("assistant.intent", { intent: "Klasse auschecken" })), [{ art: "absicht", text: "Klasse auschecken" }]);
  assert.deepEqual(uebersetze(ereignis("assistant.intent", { intent: "x" }, "unteragent")), []);
});

test("Titel: den erzeugt die Copilot-Laufzeit, die App übernimmt ihn; leere fallen weg", () => {
  assert.deepEqual(uebersetze(ereignis("session.title_changed", { title: "Klasse ZCL_AUFTRAG erweitern" })), [{ art: "titel", titel: "Klasse ZCL_AUFTRAG erweitern" }]);
  assert.deepEqual(uebersetze(ereignis("session.title_changed", { title: "  " })), []);
});
