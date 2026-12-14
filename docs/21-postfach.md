# 21 – Postfach neu: Reiter, Quelle, Kontext, fertige Läufe

Status: **gebaut am 2026-12-14, hier mit Tests und einer Probe-Instanz im Simulationsmodus (Chrome, Beispieldaten)
geprüft. Mit echtem Copilot nicht geprüft (E-40) – die Abnahme am Firmenrechner steht aus, Checkliste unten.**
Grundlage: Auftrag David vom 2026-12-14 („besser verstehen, aus welchem Kontext das Tool aufgerufen wird; Meldungen,
geplante Aufgaben und fertige Aufgaben klar trennen; clean, ohne Erklärtexte“), Entscheidung E-164.

## Was neu ist

- **Vier Reiter nach Art**, mit Zähler: **Offen** (Freigaben und Rückfragen, auf die ein Agent wartet),
  **Meldungen** (Regel „melden“; ungelesene mit Punkt, „Alle gelesen“), **Fertig** (beendete Läufe geplanter
  Aufgaben mit Ergebnis; ungesehene mit Punkt, „Alle gelesen“), **Erledigt** (entschiedene Freigaben und Rückfragen).
  Ohne Wahl öffnet der erste Reiter, in dem etwas zu tun ist.
- **Quelle als farbige Marke** an jedem Eintrag: lila mit Uhr = geplante Aufgabe, blau mit Verzweigung = Workflow
  (mit Laufnummer). Klick öffnet den Lauf. Rechts oben filtert ein Umschalter Alle | geplant | Workflow.
- **Kontext je Eintrag** (`server/postfach/kontext.ts`), nur herausgesucht aus dem Verlauf, keine KI:
  - **Agent** (und „beauftragt von …“, wenn ein Orchestrator ihn beauftragt hat),
  - **Anlass**: was der Agent direkt vor dem Aufruf geschrieben oder gedacht hat – als Zitat über den Argumenten,
    lange Texte auf Klick ganz,
  - zugeklappt **Kontext**: der **Auftrag** (letzte Nachricht an den Agenten, ohne den Hinweis der App) und **Davor**:
    die Tools, die er in dieser Runde schon benutzt hat (fehlgeschlagene rot).
- **Karten**: Kopf mit Symbol (gelb Freigabe, blau Rückfrage, grau Meldung), Tool und Kurzfassung bzw. die Frage, Zeit.
  Offene Freigaben und Rückfragen sind aufgeklappt, alles andere zu. Freigabe: Freigeben · Ablehnen, darunter
  „Änderung wünschen …“. Rückfrage: der **Fragedialog wie im Chat** – jede Frage mit den Vorschlägen des Agenten zum
  Anklicken (Mehrfachauswahl mit eckigen Haken) und einem Feld für eine eigene Antwort, dazu der Anlass; „Antworten“ und
  „Nicht beantworten“ (E-166). Meldung: Haken „Gelesen“ direkt im Kopf.
- **Fertig**: zugeklappt Name und erste Zeile des Ergebnisses, aufgeklappt das Ergebnis als Markdown, „Öffnen“
  (Lauf als Chat) und Kopieren. Aufklappen gilt als gelesen – der Zähler „Geplante Aufgaben“ in der Navigation sinkt mit.
- Keine Hinweistexte mehr auf der Seite; Erklärungen nur als Tooltip.
- Die Lauf-Ansicht der Workflows benutzt weiter die alte `PostfachKarte`.

Code: [PostfachSeite.tsx](../oberflaeche/seiten/PostfachSeite.tsx), [komponenten/postfach/](../oberflaeche/komponenten/postfach/),
`server/postfach/kontext.ts`, `GeplantDienst.fertigeLaeufe`/`markiereLaufGesehen`, neue Routen
`GET /api/geplant/fertig`, `POST /api/geplant/laeufe[/:aufgabeId]/gesehen`, `POST /api/postfach/meldungen/gelesen`.
Tests: `server/postfach/kontext.test.ts`.

## Abnahme am Firmenrechner

1. Geplante Aufgabe mit einem Tool auf Regel „Freigabe“ (z. B. Outlook `entwurf_erstellen`) „Jetzt ausführen“:
   Eintrag unter **Offen** mit lila Marke (Name der Aufgabe), Agent, Anlass-Zitat und Argumenten.
2. **Kontext** aufklappen: Auftrag = Prompt der Aufgabe, unter „Davor“ die Tools, die der Agent vorher benutzt hat.
3. Freigeben bzw. Ablehnen bzw. „Änderung wünschen“: der Agent macht weiter, der Eintrag wandert nach **Erledigt**.
4. Workflow mit Freigabe starten (nicht aus dem Chat): blaue Marke mit Laufnummer, Klick öffnet die Lauf-Ansicht.
5. Ein Tool auf „melden“ stellen und in einer geplanten Aufgabe benutzen lassen: Eintrag unter **Meldungen** mit Punkt;
   Haken im Kopf bzw. „Alle gelesen“ nimmt ihn zur Kenntnis.
6. Nach dem Lauf: Eintrag unter **Fertig** mit Punkt; Aufklappen zeigt das Ergebnis, Zähler „Geplante Aufgaben“ sinkt.
7. Umschalter geplant | Workflow und Suche (Tool, Agent, Name der Aufgabe, Text) filtern.
8. **Wichtig zu prüfen:** ob Copilot vor Tool-Aufrufen Text oder Denken liefert – sonst bleibt das Anlass-Zitat leer
   (dann steht nur der Kontext da).
