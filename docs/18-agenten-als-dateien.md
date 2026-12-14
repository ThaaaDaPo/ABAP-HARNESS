# 18 – Agenten als Dateien (*.agent.md)

Status: **gebaut am 2026-12-13, hier mit Tests und in der Simulation über die Schnittstelle geprüft
(die Übernahme lief auf einer Kopie der lokalen Datenbank). Die Abnahme am Firmenrechner steht aus – die
Checkliste steht unten.**
Grundlage: Vorschlag David vom 2026-12-13, Entscheidungen E-145 bis E-148, Vorschläge V-90 bis V-98, Frage A1.

## Wozu

Bisher standen die Agenten in der Datenbank. In Eclipse und VS Code sind Agenten bei GitHub Copilot Dateien
`*.agent.md` (unter `.github/agents/`). Jetzt sind sie es hier auch. So lassen sie sich zwischen Eclipse und der
App austauschen, mit einem Editor ändern und wie Instructions und Skills in einem Ordner ablegen.

## Wo und wie

- Ort: `<Instructions-Ordner>/agents/<id>.agent.md`, Standard `daten/instructions/agents/`. Die App legt den
  Ordner beim Start an.
- `<id>` ist die Kennung, auf die Chats, Workflows und geplante Aufgaben zeigen. Sie entsteht beim Anlegen aus
  dem Namen und bleibt, wenn sich der Name ändert (V-90).
- Die Datei ist die Wahrheit: Jede Abfrage liest sie neu. Von Hand Geändertes gilt sofort, in laufenden Chats
  ab der nächsten Sitzung (V-94).

```markdown
---
name: ABAP-Entwickler
description: Entwickelt ABAP im SAP-Entwicklungssystem
model: claude-sonnet-4.5
tools: ['adt/*', 'jira/ticket_lesen', 'jira/tickets_suchen']
denkaufwand: high
kontext: lang
instructions: ['abap.instructions.md']
skills: ['abap-review']
workflows: ['ticket-umsetzen']
beauftragt: ['doku-agent']
max-auftraege: 20
regeln:
  adt/*: freigabe
  adt/aktivieren: melden
  eingebaut/projekt_schreiben: verbieten
  jira/ticket_loeschen: verbieten
  skills/skript_ausfuehren: freigabe
---
Du entwickelst ABAP …
```

| Schlüssel | Wer kennt ihn | Bedeutung |
|---|---|---|
| `name` | Copilot | Anzeigename. Fehlt er, gilt die Kennung |
| `description` | Copilot | Feld „Beschreibung“ im Formular |
| `model` | Copilot | Modell bei Aufträgen (Modell-ID; leer = automatisch) |
| `tools` | Copilot | MCP-Server dieser App als `server/*`. Fehlt `tools:`, gelten alle Server. Verbotene Tools fehlen hier (E-146) |
| `denkaufwand`, `kontext` | nur hier | Thinking Effort; `lang` = langes Context Window |
| `instructions`, `skills`, `workflows` | nur hier | Zuordnungen wie im Formular |
| `beauftragt`, `max-auftraege` | nur hier | „Darf beauftragen“ (Kennungen) und Höchstzahl der Aufträge |
| `regeln` | nur hier | Regel je `server/tool`, `server/*` = Standardregel des Servers. Dazu `skills/skript_ausfuehren` und `eingebaut/<tool>` für die eingebauten Werkzeuge (E-162, ohne Eintrag: Erlauben) |
| `projekt-tools` | bis 2026-12-14 | Wird beim Lesen zu Regeln (nicht Angehakte = `eingebaut/<tool>: verbieten`) und beim Speichern entfernt (E-162) |
| Text unter dem Kopf | Copilot | der Auftrag (Systemprompt) |

Was den Vorgabewert hat, fehlt in der Datei. Schlüssel, die die App nicht kennt (`handoffs`, `argument-hint`
…), bleiben beim Speichern stehen (V-91).

## Import und Export

- **Exportieren** (oben beim Agenten) lädt die Datei so herunter, wie sie im Ordner liegt. In Eclipse gehört sie
  nach `.github/agents/` im Projekt.
- **Agent importieren** (Hochladen-Symbol links oben neben „+“, seit E-156) nimmt eine `.agent.md`, auch eine ältere `.chatmode.md`. Die
  Kennung kommt aus dem Dateinamen. Gibt es den Agenten schon, fragt die App: ersetzen oder unter anderem Namen.
- Beim Import bleibt nur, was die App kennt (E-147): Copilot-Werkzeuge wie `edit` und `search`, unbekannte Server
  und Tools, unbekannte Modelle, Instructions, Skills, Workflows und Agenten fallen weg. Die Seite zeigt, was
  weggefallen ist. Das Modell erkennt der Import auch am Anzeigenamen („Claude Sonnet 4.5 (copilot)“).
- Eine Datei aus Eclipse hat keine `regeln:`. Nennt sie unter `tools:` nur einzelne Tools eines Servers, verbietet
  der Import die übrigen Tools dieses Servers. Sonst gilt überall „Freigabe nötig“ (V-93).

## Agenten-Seite

Die Oberfläche ist nur so weit geändert, wie nötig war (E-148):

- Umschalter **Formular | Markdown** wie bei Skills. Markdown zeigt die Datei als Text. Gespeichert wird sie so,
  wie sie dasteht; geprüft wird sie wie das Formular (unbekannte Agenten oder Server werden abgelehnt).
  Die Regel-Tabelle steht nur im Formular-Modus (V-97).
- **Neuer Agent** fragt nach dem Namen.
- Neues Feld **Beschreibung**. Unter dem Namen steht der Dateiname.

## Übernahme aus der Datenbank

Beim ersten Start legt die App jeden Agenten aus der Tabelle `agenten` als Datei ab, mit seinen Regeln aus
`tool_regeln`, und löscht beide Tabellen (V-96). `standard` und `sprache` behalten ihre Kennung. Agenten mit
zufälliger Kennung (UUID) bekommen eine aus dem Namen. Was auf die alte Kennung zeigte, zieht mit: Chats,
geplante Aufgaben, Verbrauch, Workflow-Dateien, laufende Workflows und „Darf beauftragen“. Die Konsole meldet
„Agenten aus der Datenbank als Dateien abgelegt: …“.

## Code

- `server/agenten/agent-datei.ts`: Format lesen und schreiben (ohne Dateizugriff)
- `server/agenten/agenten-ordner.ts`: Ablage im Ordner (ersetzt `server/datenbank/agenten.ts`)
- `server/agenten/tool-regeln.ts`: Regeln in der Datei (ersetzt `server/datenbank/tool-regeln.ts`)
- `server/agenten/agenten-austausch.ts`: Import und Export
- `server/agenten/aus-datenbank.ts`: einmalige Übernahme
- `gemeinsam/markdown/kopf-listen.ts`: Listen und Zuordnungen im Kopf
- `oberflaeche/komponenten/agent/AgentMarkdown.tsx`, `AgentImport.tsx`
- Tests: `server/agenten/agent-datei.test.ts`, Übernahme in `server/datenbank/datenbank.test.ts`

## Abnahme am Firmenrechner

1. Nach dem Start meldet die Konsole „Agenten aus der Datenbank als Dateien abgelegt: …“. In
   `<Instructions-Ordner>/agents/` liegt je Agent eine `.agent.md`.
2. Agenten-Seite: dieselben Agenten mit denselben Einstellungen und Regeln wie vorher. Chats, Workflows und
   geplante Aufgaben arbeiten mit ihren Agenten weiter, die Verbrauchsseite zeigt sie mit Namen.
3. Neuer Agent: Der Name wird abgefragt, `<name>.agent.md` entsteht. Formular ändern und speichern, eine Regel
   ändern: beides steht in der Datei.
4. Markdown-Modus: Text ändern und speichern, z. B. `description:`. Das Formular zeigt die Änderung. Ein
   unbekannter Agent unter `beauftragt:` wird mit Meldung abgelehnt.
5. Die Datei in einem Editor ändern: Die Seite zeigt die Änderung nach dem Neuladen.
6. Exportieren und in Eclipse unter `.github/agents/` ablegen: Erscheint der Agent in Copilot? Wird `model`
   erkannt? Stören die zusätzlichen Schlüssel? (Frage A1)
7. Einen Agenten aus Eclipse importieren: Name, Beschreibung, Auftrag und bekannte Server sind übernommen, und
   die Seite meldet, was weggefallen ist. Ein zweiter Import fragt nach „ersetzen oder anderer Name“.
8. Chat mit einem übernommenen und einem importierten Agenten: Tools und Freigaben verhalten sich nach den
   Regeln in der Datei.
