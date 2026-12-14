# Ideen: Arbeitsplatz der Zukunft

Stand: 2026-12-14 · Ideensammlung, **nichts davon ist entschieden** – alles hier ist Vorschlag.
Wenn ein Punkt angegangen wird: Konzept ausarbeiten, offene Fragen nach `05-offene-fragen.md`,
Entscheidungen nach `06-entscheidungen.md`.

## Ausgangslage

Die App deckt schon viel ab:

- **Agenten, die arbeiten**: Chat, Workflows, geplante Aufgaben, Beauftragung (Orchestrator)
- **Wissen**: Projekte mit Gedächtnis, Instructions, Skills
- **Kanäle**: ADT (SAP), Outlook, Sprechen, Word/Excel/PowerPoint
- **Kontrolle**: Freigaben, Postfach, Ablauf-Baum, Regeln je Tool

Was fehlt, ist die Ebene **Mensch im Arbeitstag**: Wo stehe ich, was ist wichtig, was habe ich
geschafft? Die App ist stark im Ausführen, aber noch schwach darin, Davids Tag zu organisieren.

---

## 1. Zentrale To-do-Liste (Idee von David)

Eine Liste, die David pflegt und die Agenten pflegen. Projekte haben eigene To-dos (von Mensch oder
KI), die auch in der zentralen Liste erscheinen.

Gedanken dazu:

- **Abgrenzung klären** gegenüber dem, was es schon gibt:
  - Postfach = „jemand wartet auf mich“ (Freigaben, Rückfragen)
  - `plan_setzen` = Plan eines Agenten innerhalb eines Chats
  - Jira = Tickets
  - To-do = „das muss erledigt werden, egal von wem“
- **Zuständig: ich oder ein Agent.** Ein To-do, das einem Agenten zugewiesen wird, wird zum Auftrag
  (Beauftragung und Unter-Chats gibt es schon).
- **Projekt-To-dos als Markdown** (`<projekt>/todos.md`), passend zum übrigen Projekt-Gedächtnis.
  Die zentrale Liste sammelt sie nur ein. Lesbar, und Agenten pflegen sie über die
  Projekt-Werkzeuge.
- **Herkunft sichtbar** (E-114): von mir, von Agent X aus Chat Y, aus Mail, aus Meeting.

Offene Fragen:

- Wo liegen To-dos ohne Projekt – eigene Datei im Workspace oder Datenbank?
- Was gehört zu einem To-do: Fälligkeit, Priorität, Status, Verweis (Chat, Mail, SAP-Objekt, Ticket)?
- Darf ein Agent To-dos ohne Freigabe anlegen, abhaken, löschen?
- Verhältnis zu Jira: spiegeln, verknüpfen oder getrennt halten?
- Nimmt ein Agent ihm zugewiesene To-dos selbst auf, oder muss David den Auftrag starten?

---

## 2. Startseite „Heute“

Ein Blick am Morgen: Termine, offene Freigaben, fällige To-dos, was Agenten über Nacht getan
haben, wichtige Mails. Die Daten sind fast alle schon da (Outlook, Postfach, geplante Aufgaben) –
es fehlt der Ort, der sie zusammenführt. Gehört eng mit der To-do-Liste zusammen.

## 3. Agenten reagieren auf Ereignisse

Bisher starten Agenten manuell, durch Auftrag oder nach Zeitplan. Fehlt: **Auslöser durch
Ereignisse** – neue Mail von X, Ticket mir zugewiesen, ATC-Befund, To-do einem Agenten
zugewiesen. Eine geplante Aufgabe, die alle 10 Minuten nachsieht, ist nur eine Notlösung.

## 4. Jira und Confluence anbinden

Steht in der Vision an erster Stelle, ist aber nie gebaut worden (Phase 2 übersprungen, E-62).
Der Jira/Confluence-MCP-Server ist in der Firma vorhanden. Spätestens mit der To-do-Liste sollte
klar sein, wie beides zusammenhängt.

## 5. Meetings vor- und nachbereiten

Lokale Erkennung (sherpa-onnx) und der Kalender sind schon da. Vor dem Termin ein kurzes Briefing
(„worum geht's, was ist offen“), danach aus Davids Notizen (gesprochen oder getippt) eine
Zusammenfassung mit To-dos.

Achtung: Gespräche mit Kollegen aufnehmen ist heikel (Einwilligung, Betriebsrat). Eigene Notizen
diktieren ist unproblematisch.

## 6. Schnell etwas festhalten

Tastenkürzel oder Sprache („merk dir: …“) → landet sofort irgendwo, ein Agent ordnet es später
ein (To-do, Projektnotiz, Termin). So landet ein Gedanke nicht im falschen Chat.

## 7. Suche über alles

Chats, Projekte, Postfach, Dateien, Ergebnisse. Schon für später gemerkt (E-106). Wird wichtiger,
je mehr in der App liegt. Dazu passt eine Befehlspalette (Strg+K).

## 8. Agenten lernen aus Korrekturen

Ablehnungen und Änderungswünsche sind heute nach dem Chat verloren. Idee: Die App erkennt Muster
(„du lehnst `mail_senden` ohne Entwurf immer ab“) und **schlägt** eine Regel oder eine Ergänzung
der Instructions **vor** – sichtbar und erst nach Bestätigung, nie still im Hintergrund.

## 9. Tages- und Wochenbericht

Aus Chats, Keeps, Mails und erledigten To-dos ein Rückblick: Was habe ich gemacht? Für
SAP-Entwickler besonders nützlich: **Vorschlag für die Zeitbuchung** (CATS). Gleichzeitig ein
Nachweis, was Agenten unter Davids Benutzer getan haben – das wird in der Firma irgendwann gefragt.

## 10. Unterbrechungen steuern

Mehr Agenten bringen mehr Meldungen. Fokuszeiten, gebündelte Benachrichtigungen, dringende
Rückfragen getrennt von solchen, die warten können. Sonst wird die App selbst zur Störquelle.

---

## Später, über den Piloten hinaus

- **Team**: Agenten und Skills mit Kollegen teilen, Aufgaben an Menschen übergeben
  (Import/Export als Datei ist ein Anfang).
- **Unterwegs**: Freigaben vom Handy – passt nicht zum lokalen Betrieb auf dem Firmenrechner,
  eher nicht.
- **Budget je Aufgabe oder Workflow**: Bei 10.000 Credits sollte eine geplante Aufgabe, die aus
  dem Ruder läuft, nicht alles aufbrauchen.

## Empfohlene Reihenfolge (Vorschlag)

1. **To-do-Liste zusammen mit der Startseite „Heute“** – die Liste allein wäre nur eine weitere
   Seite, mit „Heute“ wird sie zum Mittelpunkt des Tages.
2. **Ereignisse als Auslöser** – erst damit arbeiten Agenten ohne David weiter.
3. Danach je nach Bedarf: Jira, Meetings, Suche, Bericht.
