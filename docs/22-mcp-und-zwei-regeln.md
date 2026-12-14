# 22 – MCP-Seite neu, Eingebaut | Hinzugefügt, zwei Freigabe-Regeln

Status: **gebaut am 2026-12-14, hier mit Tests und einer Probe-Instanz im Simulationsmodus (Chrome, Kopie der
Daten) geprüft. Mit echtem Copilot nicht geprüft (E-40) – die Abnahme am Firmenrechner steht aus, Checkliste unten.**
Grundlage: Auftrag David vom 2026-12-14 („MCP-Seite clean und minimalistisch; eingebaut und hinzugefügt trennen, auch
bei Agenten; Tools bei den Agenten im selben Stil; Freigabe mit zwei Optionen: im Chat und bei Aufgabe/Workflow“),
Entscheidungen E-167 und E-168.

## Was neu ist

- **MCP-Seite**: links „Eingebaut“ (ADT, Outlook) und „Hinzugefügt +“. Das „+“ öffnet den Editor für `mcp.json`
  (Kopf mit Pfad, ⓘ mit der Format-Hilfe als Tooltip, Speichern/Verwerfen, „⋯“ → Neu einlesen); darunter die
  eingetragenen Server. Ein roter Punkt an „Hinzugefügt“ zeigt Fehler in der Datei.
- **Server-Ansicht**: Kopf mit Name und Befehl bzw. Adresse („Eingebaut“ bei ADT/Outlook), „⋯“ mit „Tools neu auslesen“
  und „In mcp.json bearbeiten“. Darunter bei eingebauten **Verbindung** (Gegenstelle als Umschalter wie
  „Formular | Markdown“, Felderklärungen im Tooltip, Speichern nur bei Änderungen), dann **Tools** (Name, „lesend“,
  Beschreibung in zwei Zeilen) und **Benutzt von** (Agenten).
- **Agenten-Liste**: „Eingebaut“ (Standard, Sprachassistent) und „Hinzugefügt“ mit Import und „+“.
- **Leiste „Hinzufügen“** (Agenten-Seite → Werkzeuge): Gruppen „Eingebaut“ (ADT, Outlook, eingebaute Werkzeuge),
  „Hinzugefügt“ (aus `mcp.json`), „Workflows“. In der Mitte stehen eingebaute Server vor hinzugefügten.
- **Zwei Regeln je Tool** (E-168): über den Werkzeugen die Spalten **Chat** und **Aufgabe/Workflow**; je Server und
  aufgeklappt je Tool eine Auswahl pro Spalte. Server-Zeile Aufgabe/Workflow: „Wie im Chat“ oder eine Regel; Tool-Zeile:
  „Standard (…)“ zeigt, was ohne eigene Regel gilt. Tool-Zeilen sehen aus wie auf der MCP-Seite (`ToolText`).

## Wie die Regel entsteht

| Wo der Agent arbeitet | Regel |
|---|---|
| Chat, dort beauftragte Agenten (auch über mehrere Stufen), Sprachassistent | Chat (`regeln:`) |
| Geplante Aufgabe, Workflow (auch aus dem Chat gestartet), dort beauftragte Agenten | Aufgabe/Workflow |

Aufgabe/Workflow: eigene Regel des Tools → Standardregel des Servers für Aufgabe/Workflow → Regel im Chat. Ist ein Tool im
Chat ausgeschaltet (Verbieten), ist es überall aus. Probelauf und Tool-Sperre geplanter Aufgaben wirken wie bisher obendrauf.
Bestimmt wird die Umgebung in `umgebungDer` ([aufgaben.ts](../server/datenbank/aufgaben.ts)), die Auflösung steht in
[gemeinsam/regeln.ts](../gemeinsam/regeln.ts) (Gateway und Oberfläche benutzen dieselbe).

Datei des Agenten:

```markdown
regeln:
  jira/*: erlauben
regeln-hintergrund:
  jira/*: freigabe
  jira/ticket_lesen: erlauben
```

Code: [McpSeite.tsx](../oberflaeche/seiten/McpSeite.tsx), [komponenten/mcp/](../oberflaeche/komponenten/mcp/),
[agent/ServerZeile.tsx](../oberflaeche/komponenten/agent/ServerZeile.tsx), [agent/RegelPaar.tsx](../oberflaeche/komponenten/agent/RegelPaar.tsx),
`server/agenten/tool-regeln.ts`, `agent-datei.ts` (`regeln-hintergrund:`), `gateway.ts` (`umgebung`), Route
`PUT /api/agenten/:id/regeln/:server/:tool` mit `{ regel, umgebung }`.
Tests: `server/gateway/gateway.test.ts`, `server/agenten/agent-datei.test.ts`, `server/datenbank/umgebung.test.ts`.

## Abnahme am Firmenrechner

1. MCP-Server: links „Eingebaut“ mit ADT und Outlook, darunter „Hinzugefügt +“ mit den Servern aus `mcp.json`.
2. „+“ öffnet den Editor; einen Server eintragen, Speichern: er erscheint unter „Hinzugefügt“ mit seinen Tools.
   Kaputtes JSON: roter Punkt an „Hinzugefügt“, Meldung über dem Editor.
3. ADT: Umschalter Übungssystem | SAP-System; Felder mit Tooltip; „Speichern“ erst nach einer Änderung. SSO-Anmeldung wie bisher.
4. Agenten: links „Eingebaut“ (Standard, Sprachassistent), „Hinzugefügt“ mit Import und „+“.
5. Agent mit ADT: Spalten „Chat“ und „Aufgabe/Workflow“; ADT im Chat „Erlauben“, für Aufgabe/Workflow „Freigabe“.
   Im Chat speichert der Agent ohne Rückfrage; in einer geplanten Aufgabe mit demselben Agenten wartet `speichern`
   auf Freigabe (Postfach bzw. Chat des Laufs). Ebenso in einem Workflow.
6. Ein Tool im Chat-Spalten-„Standard“ lassen, für Aufgabe/Workflow „Erlauben“: läuft in der geplanten Aufgabe ohne Rückfrage.
7. Agenten-Datei im Markdown-Modus: `regeln-hintergrund:` steht da; Export/Import nimmt den Block mit.
8. Orchestrator im Chat beauftragt einen Agenten: es gilt dessen **Chat**-Regel; in einer geplanten Aufgabe die für Aufgabe/Workflow.
