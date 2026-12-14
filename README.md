# ABAP-HARNESS

KI-Plattform mit Harness für die ABAP-Entwicklung: Agenten über das GitHub Copilot SDK anlegen,
verwalten und betreiben.

Stand: **Phase 1, Schritt 4** – Agenten mit eigenem Auftrag, Modell, MCP-Servern, Regeln je Tool,
Instructions und Skills; Chats mit Live-Ansicht (Markdown), Agent und Modell je Chat wählbar,
Chats laufen gleichzeitig; Freigaben und Rückfragen im Chat; Verbrauchsanzeige;
Simulation und Copilot-Anbindung. Dazu **Phase 3**: der ADT-MCP zum Entwickeln von ABAP, und
**Workflows**: grafischer Builder mit fünf Bausteinen, Postfach und Zeitsteuerung, und **Sprechen** mit einem Voice
Agent (siehe unten). Seit 2026-12-07 außerdem: **Dateien anhängen** (fast jede Art, im Chat und in
Workflows), lesbares **Postfach** mit Filter und Suche, **Verbrauch live**, eigener **Arbeitsordner je
Aufgabe**, **MCP-Server über HTTP/SSE** und die **SAP-Anmeldung im Hintergrund** – siehe
[docs/13-luecken-geschlossen.md](docs/13-luecken-geschlossen.md).
Seit 2026-12-08: **neue, dunkle Oberfläche** – Seitenleiste mit allen Chats, Chat in Runden (leise
Prozess-Zeile mit der aktuellen Aktion, Antwort groß darunter), Code-Änderungen mit **Keep/Undo** unter
der Antwort, **Fragedialog** für Rückfragen, Modell/Thinking Effort/Context Window unter dem
Eingabefeld und das **Mikrofon im Chat** – siehe [docs/14-oberflaeche-neu.md](docs/14-oberflaeche-neu.md).
Seit 2026-12-13: eingebauter **Outlook-MCP** (Mails, Kalender, Aufgaben über COM) – siehe
[docs/19-outlook.md](docs/19-outlook.md).
Seit 2026-12-10: **Unter-Chats** der beauftragten Agenten in der Seitenleiste, Chats laufen beim Wechseln
sichtbar weiter, **roter Punkt**, wo ein Agent auf dich wartet, Agent-Auswahl unten, **Titel von Copilot**.
Seit dem Abend: **Projekte** – ein Thema mit eigenen Chats und einem Gedächtnis aus Markdown-Dateien, das
jeder Chat des Projekts kennt (siehe unten und [docs/15-projekte.md](docs/15-projekte.md)).
Seit 2026-12-13: **Geplante Aufgaben** – ein Prompt, der nach Zeitplan als eigener Chat läuft (siehe unten
und [docs/16-geplante-aufgaben.md](docs/16-geplante-aufgaben.md)).
Am selben Tag: **Instructions & Skills neu** – Editor neben Markdown, Skills mit `scripts/`, `references/`,
`assets/`, Import/Export und Skripte über `skript_ausfuehren` (siehe unten und
[docs/17-skills-editor.md](docs/17-skills-editor.md)).
Planung und Entscheidungen stehen in [docs/](docs/).

## Starten

Voraussetzung: Node.js ab 22.16.

```
npm install
npm start
```

Dann im Browser `http://localhost:4711` öffnen. Die App ist nur auf diesem Rechner erreichbar.

Ohne `einstellungen.json` läuft sie im **Simulationsmodus**: Statt eines echten Modells spielt sie
ein Drehbuch ab ([server/laufzeit/simulation/drehbuch.json](server/laufzeit/simulation/drehbuch.json)).

### Mit echtem Copilot

1. Copilot anmelden: `npx @github/copilot` starten, dort `/login`, danach `/exit`.
2. `copy einstellungen.beispiel.json einstellungen.json` und darin ändern:
   - `"modus": "copilot"`
   - `"workspaceOrdner"`: der Ordner, in dem der Agent arbeiten darf, z. B. `"D:/agenten-workspace"`
     (Schrägstriche `/` oder doppelte `\\` verwenden)
   - `"instructionsOrdner"`: Ordner mit `*.instructions.md` und Skill-Ordnern (je mit `SKILL.md`)
   - `"modell"` und `"agent"`: nur für den allerersten Start – daraus entsteht der Agent „standard“.
     Danach werden Agenten in der App eingestellt.
3. `npm start`, dann die App im Browser öffnen.

Der Agent darf Dateien nur in seinem Arbeitsordner lesen und schreiben: Jede Aufgabe (Chat, beauftragter
Agent, Aufgabe eines Workflows) hat einen eigenen unter `<workspaceOrdner>/aufgaben/<id>`. Dazu darf er die
Ordner seiner Skills lesen. Shell-Befehle und Internetzugriff sind gesperrt; Skripte aus Skills laufen nur über
`skript_ausfuehren`.

### Dateien anhängen

Im Chat über **Datei …**, durch Ziehen auf das Eingabefeld oder Einfügen (Screenshot). Text und
Quelltext, Word, Excel, PowerPoint und OpenDocument liest die App aus, PNG/JPEG/GIF/WebP gehen als
Bild ans Modell; andere Dateien werden abgelegt und benannt. **PDFs nimmt die App nicht an** (E-103).
Die Dateien liegen im Arbeitsordner unter `eingaben/`. Bis 25 MB je Datei, 10 Dateien je Nachricht. In
Workflows ebenso über ein Input-Feld „Datei“. Wird ein Chat gelöscht, geht sein Arbeitsordner mit.

Umgekehrt stellt der Agent Dateien aus seinem Arbeitsordner mit `datei_bereitstellen` bereit: Sie stehen als
Download unter seiner Antwort. Word-, Excel- und PowerPoint-Dateien erzeugt er mit `word_erstellen` (aus Markdown),
`excel_erstellen` und `powerpoint_erstellen` (Folien mit Markdown; `server/dateien/word-schreiben.ts`, `excel-schreiben.ts`,
`powerpoint-schreiben.ts`) – ohne zusätzliches Paket. Die **Spalte rechts** im Chat ist anfangs zu und geht auf, sobald der
Agent etwas hineinbringt (Knopf oben rechts schaltet sie); sie zeigt Plan, geänderte
Dateien und ABAP-Objekten (Klick: groß mit Vorher | Vergleich | Nachher), Downloads, beauftragten Agenten,
Angehängtem, Projektgedächtnis und Kontext – siehe [docs/20-chat-spalte.md](docs/20-chat-spalte.md).

Antworten des Agenten und Abschnitte eines Workflow-Ergebnisses lassen sich über ⧉ kopieren (Markdown;
Tabellen so, dass sie sich in Excel einfügen lassen).

### Projekte

In der Seitenleiste über der Liste auf **Projekte** umschalten, dann **Neues Projekt**: Name, Beschreibung,
Instructions für alle Agenten im Projekt und Dateien; Links (Confluence, Jira) gehören in die Beschreibung. Die Chats eines Projekts
stehen aufklappbar unter ihm. Jeder Agent im Projekt bekommt `PROJEKT.md` (Ziel, Stand, nächste Schritte)
ganz mit und liest den Rest bei Bedarf: `entscheidungen.md`, `offene-fragen.md`, `sap-objekte.md`,
`notizen/`, `quellen/` (hochgeladen, nur lesen). Er pflegt das Gedächtnis selbst, mit den
Projekt-Werkzeugen (Agenten-Seite → „Projekt-Werkzeuge“, einzeln abschaltbar). Bei **Keep** einer
ADT-Änderung trägt die App das Objekt selbst in `sap-objekte.md` ein. **Stand sichern** oben im Projekt-Chat lässt den Agenten eintragen, was ein neuer
Chat wissen muss. Danach lieber einen neuen, kurzen Chat anfangen, das spart Credits. Der Ordner liegt unter
`<workspaceOrdner>/projekte/<id>`.

### Agenten, MCP-Server und Regeln

Eigene MCP-Server stehen in **`daten/mcp.json`**, im selben Format wie bei GitHub Copilot in Eclipse oder
VS Code – bearbeitet auf der Seite **MCP-Server** („+“ neben „Hinzugefügt“) oder von Hand:

```json
{
  "servers": {
    "jira":   { "type": "stdio", "command": "npx", "args": ["-y", "mein-jira-mcp"], "env": { "JIRA_TOKEN": "…" } },
    "github": { "type": "http", "url": "https://api.githubcopilot.com/mcp/", "headers": { "Authorization": "Bearer …" } }
  }
}
```

Statt `"servers"` geht auch `"mcpServers"`; ohne `type` gilt: mit `url` http, sonst stdio. Der Name ist zugleich
der Schlüssel in den Tool-Namen (`jira-ticket_lesen`) und darf nur Kleinbuchstaben, Ziffern und `_` enthalten –
**kein Bindestrich**. `{workspace}` in `args`, `env` oder `cwd` wird durch den Arbeitsordner der Aufgabe
ersetzt; ohne `cwd` startet der Server im Projektordner. Die App liest die Tools beim Start und nach jeder
Änderung aus; von Hand Geändertes übernimmt sie beim Öffnen der Seite oder über „Neu einlesen“. Der
eingebauten Server (ADT, Outlook) stehen nicht in der Datei. (Bis 2026-12-13 standen die Server in der Datenbank; der erste
Start danach schreibt sie in `mcp.json` und löscht die Tabelle.)

Jeder **Agent ist eine Datei** `agents/<id>.agent.md` im Instructions-Ordner (Standard
`daten/instructions/agents/`), im Format von GitHub Copilot in Eclipse und VS Code – so lassen sich Agenten
dort exportieren und hier importieren und umgekehrt (Seite **Agenten** → „Agent importieren“ / „Exportieren“):

```markdown
---
name: ABAP-Entwickler
description: Entwickelt ABAP im SAP-Entwicklungssystem
model: claude-sonnet-4.5
tools: ['adt/*', 'jira/ticket_lesen']
denkaufwand: high
instructions: ['abap.instructions.md']
beauftragt: ['doku-agent']
regeln:
  adt/*: freigabe
  adt/aktivieren: melden
regeln-hintergrund:
  adt/*: freigabe
---
Du entwickelst ABAP …
```

`name`, `description`, `model`, `tools` versteht Copilot; der Rest gilt nur hier (`denkaufwand`, `kontext`,
`instructions`, `skills`, `workflows`, `beauftragt`, `max-auftraege`, `projekt-tools`, `regeln`, `regeln-hintergrund`). Unter `tools`
stehen die MCP-Server dieser App als `server/*`. Beim Import bleibt nur, was die App kennt; was wegfällt
(z. B. `tools: edit`), zeigt die Seite an. Die Seite hat zwei Modi: **Formular** und **Markdown** (die Datei
als Text). Von Hand Geändertes gilt sofort, in laufenden Chats ab der nächsten Sitzung. (Bis 2026-12-13 standen
die Agenten in der Datenbank; der erste Start danach legt sie als Dateien ab und löscht die Tabellen.)

Auf der Seite **Agenten** bekommt jeder Agent seine Server (anhaken) und je Tool zwei Regeln (E-168): **Chat**
(`regeln:`) und **Aufgabe/Workflow** (`regeln-hintergrund:`, gilt in geplanten Aufgaben und Workflows samt dort
beauftragter Agenten; was dort fehlt, gilt wie im Chat):

| Regel | Wirkung |
|---|---|
| Erlauben | wird ausgeführt |
| Erlauben + melden | wird ausgeführt und gemeldet |
| Freigabe nötig | wartet im Chat als Vorschlag, bis du freigibst, verwirfst oder Änderungen wünschst |
| Verbieten | wird dem Agenten nicht angeboten und abgelehnt |

Server, die einem Agenten nicht zugeordnet sind, kann er nicht benutzen. Welcher Agent einen Chat
bearbeitet, steht unten in der Leiste unter dem Eingabefeld und lässt sich jederzeit wechseln.

Unter **Darf beauftragen** hakt man Agenten an, die dieser Agent beauftragen darf – dann ist er ein
**Orchestrator**: Im Chat gibt er anderen Agenten Aufträge (je Auftrag eine Karte mit Stand,
Ergebnis und Verlauf; Freigaben der Beauftragten erscheinen im selben Chat), und im Workflow passt er
in den Orchestrator-Baustein. Jeder beauftragte Agent erscheint links als **Unter-Chat** unter seinem
Auftraggeber (einklappbar); ein Klick zeigt seinen Verlauf. Die Höchstzahl der Aufträge gilt im Chat je Nachricht. Orchestratoren
lassen sich ebenfalls beauftragen und beauftragen dann weiter; nur Kreise sperrt die App. Auch der
Sprachassistent hat „Darf beauftragen“: Er gibt angehakten Agenten aus dem Gespräch heraus Aufträge.

### ABAP entwickeln (ADT-MCP)

Eingebaut ist der Server **ADT (ABAP entwickeln)** ([mcp/adt/](mcp/adt/)). Unter **MCP-Server →
ADT** stellst du SAP-Adresse, Mandant und die Pakete ein, in denen der Agent ändern darf (Start:
`$TMP`). Angemeldet wird nur per SSO: Die App meldet sich zuerst unsichtbar an (eigenes Edge-Profil,
Zertifikat wird automatisch gewählt); klappt das nicht, öffnet sie Edge und du meldest dich dort an. Ohne SAP gibt es ein Übungssystem. Damit ein Agent ABAP entwickeln kann, auf der
Seite **Agenten** den Server ADT anhaken und die Regeln setzen. Speichert der Agent ins System,
zeigt der Chat darunter den Vergleich vorher/nachher nebeneinander mit dem Knopf **Rückgängig**
(bei neu angelegten Objekten **Objekt löschen**). Details:
[docs/09-phase-3.md](docs/09-phase-3.md).

### Outlook (E-Mail, Kalender)

Eingebaut ist auch der Server **Outlook (E-Mail, Kalender)** ([mcp/outlook/](mcp/outlook/)). Er steuert das
**klassische Outlook** des Rechners über COM (Windows PowerShell, keine Anmeldung, nur das eigene Postfach):
Mails suchen, lesen, Anhänge speichern, Entwürfe, senden, verschieben, markieren; Kalender lesen, Termine und
Besprechungen, Einladungen beantworten, freie Zeiten finden; Aufgaben. Unter **MCP-Server → Outlook** zwischen
**Übungspostfach** (Standard, nichts geht hinaus) und **Outlook** umschalten und **Verbindung testen**. Auf der
Seite **Agenten** den Server anhaken und die Regeln setzen – ohne Regel steht jedes Tool, auch `mail_senden`,
auf „Freigabe nötig“. Details: [docs/19-outlook.md](docs/19-outlook.md).

### Workflows

Auf der Seite **Workflows** baut man Abläufe grafisch aus genau fünf Bausteinen: **Start** (Auslöser:
manuell, zeitgesteuert, durch einen Agenten), **Input** (Texte, Dateien, Parameter beim Start),
**Agent** (ein vorhandener Agent erledigt eine Aufgabe mit seinen Tools, Skills und Regeln),
**Orchestrator** (ein Orchestrator-Agent verfolgt ein Ziel und beauftragt dafür selbst seine Agenten) und
**Output** (Ergebnis als Markdown, Tabelle oder Datei). Jeder Agent bekommt die Eingaben und die
Ergebnisse der Bausteine davor automatisch – ohne Platzhalter oder Ausdrücke. Agent und Orchestrator
können für jedes Element einer Liste einzeln laufen (Stapel, begrenzt parallel). Freigaben bleiben
Sache der Plattform: Sie kommen ins **Postfach** – oder in den Chat, wenn ein Agent den Workflow dort
gestartet hat –, und es wartet nur die betroffene Teilausführung. *Ausführen* zeigt den Status live an
den Bausteinen, beim Orchestrator auch, wen er beauftragt hat. Nach einem Neustart lässt sich ein Lauf
fortsetzen, ohne Tool-Aufrufe doppelt auszuführen; fehlgeschlagene Elemente eines Stapels lassen sich
einzeln wiederholen. Ein **Probelauf** verlangt für jedes verändernde Tool eine Freigabe. Wartet ein
Lauf oder ist er fertig, gibt es eine Windows-Benachrichtigung (einmal unten links einschalten), und
„Workflows“ in der Navigation zeigt, wie viele Läufe auf dich warten. Gespeichert wird je Workflow eine Datei
`<kennung>.workflow.json` im Workflow-Ordner (`workflowOrdner`, Standard `daten/workflows`); Dateien
aus früheren Versionen erscheinen als „nicht kompatibel“. Beim ersten Start entstehen drei Beispiele.
Details: [docs/12-workflow-builder.md](docs/12-workflow-builder.md).

### Instructions & Skills

Auf der Seite **Instructions & Skills** schreibt man im **Editor** (Kopf als Formular mit Hinweisen je Feld,
Abschnitte als Karten, Bausteine wie Workflow, Prüfschleife oder Beispiele) oder als **Markdown**. Gespeichert
wird immer die `.md`-Datei. Ein Skill hat neben der `SKILL.md` einen Dateibaum mit `scripts/`, `references/` und
`assets/`: Dateien anlegen, hochladen, bearbeiten, umbenennen, löschen. **Exportieren** gibt eine Instruction als
`.md` und einen Skill als ZIP aus. **Importieren** nimmt eine `.md`, ein `.zip`/`.skill` oder einen ganzen
Skill-Ordner an. Agenten dürfen die Ordner ihrer Skills lesen. Skripte (`.js`, `.mjs`, `.ps1`) starten sie mit
dem Werkzeug `skript_ausfuehren`, ohne Shell. Die Regel dafür steht auf der Agenten-Seite unter „Skripte aus
Skills“ und ist voreingestellt auf Freigabe; die Freigabe-Karte zeigt den Quelltext. Ein MCP-Server darf
deshalb nicht `skills` heißen. Details: [docs/17-skills-editor.md](docs/17-skills-editor.md).

### Geplante Aufgaben

Für kleine Abläufe ohne Builder: Auf der Seite **Geplante Aufgaben** → **Neue Aufgabe** legt man Name,
Prompt, Agent, Modell, optional ein Projekt und den Zeitplan fest (einmalig, Uhrzeit an Wochentagen oder
Intervall); einzelne Tools des Agenten lassen sich für die Aufgabe wegnehmen (z. B. „Nur lesende“). Die Seite
zeigt mittig alle Aufgaben, ein roter Punkt mit Zähler meldet neue Ausgaben. Jeder Lauf ist ein eigener Chat mit
dem Prompt als erster Nachricht. Er steht nicht bei den Chats, sondern nur bei den **Läufen** der Aufgabe (neueste
oben, Antwort groß, Ablauf aufklappbar). **Öffnen** zeigt ihn als Chat zum Weiterschreiben. Freigaben und
Rückfragen gehen im Chat des Laufs oder im **Postfach**. Lehnt man ab,
macht der Agent ohne den Schritt weiter. Wie Workflows läuft nur, was fällig wird, während die App läuft,
und nichts wird nachgeholt. Läuft oder wartet der letzte Lauf noch, entfällt der nächste Start (mit Hinweis
an der Aufgabe). Details: [docs/16-geplante-aufgaben.md](docs/16-geplante-aufgaben.md).

### Sprechen (Voice Agent)

Das **Mikrofon** unter dem Eingabefeld eines Chats startet ein Gespräch mit dem mitgelieferten
**Sprachassistenten**. Er antwortet schnell und ist nur der Kommunikationsweg: Arbeit gibt er als
Nachricht an den Agenten des Chats weiter (der kann ein Orchestrator sein), fragt den Stand ab und sagt
an, wenn der Agent fertig ist oder eine Freigabe wartet. Freigeben darf er nur auf ausdrückliches Wort.
Erkennung (Parakeet v3) und Stimme (Piper Thorsten) laufen lokal über `sherpa-onnx-node`; die Antworten
kommen vom gewählten Modell. Die Modelle (rund 530 MB) lädt die App beim Start nach `daten/modelle`,
wenn sie fehlen; klappt der Download nicht, zeigt das Sprach-Panel, wie es von Hand geht. Edge fragt
beim ersten Mal nach dem Mikrofon. Details: [docs/14-oberflaeche-neu.md](docs/14-oberflaeche-neu.md)
und [docs/11-sprechen.md](docs/11-sprechen.md).

Beim ersten Start sind zwei Stellvertreter-Server eingetragen (SAP, Jira/Confluence) mit
Beispieldaten. Sie funktionieren in der Simulation und mit echtem Copilot und können gelöscht
werden.

## Befehle

| Befehl | Wirkung |
|---|---|
| `npm start` | App starten |
| `npm run entwickeln` | wie `start`, startet bei Änderungen am Server neu |
| `npm test` | prüft Tool-Gateway, mcp.json (Format, Fehler, Übernahme aus der Datenbank), MCP-Client (stdio, HTTP, SSE), Berechtigungsregeln, Postfach, Warteschlange, Übergabenotiz, angehängte Dateien, Agenten, Instructions und Skills (Editor-Kern, Dateien, Import/Export, skript_ausfuehren), Verbrauch, den ADT-MCP samt Rückgängig, Keep und Entwürfen, den Outlook-MCP (Übungspostfach, Brücke zu PowerShell mit Stellvertreter), die Workflows (Ablauf, Stapel, Freigaben, Fortsetzen, Wiederholen, Probelauf, Orchestrator, Beispiele), den Orchestrator im Chat, Projekte, geplante Aufgaben samt Zeitsteuerung, Fragedialog und das Sprechen samt Weitergeben (ohne Modelle) |
| `npm run typpruefung` | TypeScript-Prüfung von Server und Oberfläche |

## Ordner

```
server/                 Backend (Node, TypeScript – wird ohne Bau-Schritt direkt ausgeführt)
  start.ts              Einstieg
  einstellungen.ts      liest einstellungen.json
  datenbank/            SQLite: Aufgaben, Ereignisse, Postfach, Warteschlange, Verbrauch, Workflow-Läufe (Agenten und MCP-Server nicht: Dateien)
  agenten/              Agenten als Dateien *.agent.md (Format: agent-datei.ts, Ablage: agenten-ordner.ts), Regeln je Tool,
                        Import/Export, Übernahme aus der alten Tabelle; Standard-Agent beim ersten Start, prüfen, kopieren, löschen
  instructions/         Instructions-Ordner: *.instructions.md, Skills mit SKILL.md und ihren Dateien, Import/Export, skript_ausfuehren
  adt/                  ADT in der App: Konfiguration, SSO-Anmeldung über Edge (auch im Hintergrund), eingebauter Server, Keep/Undo, Entwürfe
  outlook/              Outlook in der App: Konfiguration (Übungspostfach | Outlook), eingebauter Server, Verbindung testen
  arbeitsordner/        Arbeitsordner je Aufgabe (<workspace>/aufgaben/<id>), der Platzhalter {workspace}, Löschen
  dateien/              Angehängte Dateien: ablegen, Art erkennen, Text auslesen (Office über eigenen ZIP-Leser), Text für den Agenten
  laufzeit/             Agenten-Laufzeit, austauschbar
    laufzeit.ts         die gemeinsame Schnittstelle
    copilot/            echtes Copilot SDK, Berechtigungsregeln, Gateway-Hooks
    simulation/         Drehbuch statt Modell
  gateway/              Tool-Gateway: entscheidet je Aufruf nach der Regel des Tools
  mcp/                  MCP-Server: mcp.json lesen und prüfen (mcp-datei.ts), Server-Liste mit Tools im Speicher (server-liste.ts),
                        eigener kleiner MCP-Client (transport/: stdio, HTTP, SSE), Aufrufe ohne Agent, Stellvertreter, Übernahme aus der alten Tabelle
  postfach/             Aktionen im Postfach (freigeben, verwerfen, antworten), Plattform-Tools des Agenten
  chat/                 Ablauf Nachricht → Warteschlange → Agent → Anzeige, Live-Verteilung, Übergabenotiz
  workflows/            Workflows: Engine (motor.ts), Ausführer je Baustein, ergebnis_melden, Dateien
  geplant/              Geplante Aufgaben: anlegen, prüfen, ausführen, Stand und Ergebnis je Lauf
  zeitsteuerung/        Zeitpläne für Workflows und geplante Aufgaben (nur solange die App läuft, ohne Nachholen)
  beauftragung/         Orchestrator als Fähigkeit von Agenten: agent_beauftragen im Chat und im Workflow
  ablauf/               Ablauf-Baum: wer in einem Lauf bzw. bei Aufträgen im Chat was getan hat (aus dem Gespeicherten)
  sprache/              Voice Agent: Modelle laden, Erkennung/Stimme/VAD (sherpa-onnx), Gesprächsablauf, Werkzeuge zum Weitergeben an den Chat
  http/                 HTTP-Server und Routen
oberflaeche/            React-Oberfläche
  seiten/               ganze Seiten
  komponenten/          Bausteine der Seiten (chat/: Runden, Prozess, Fragedialog, Änderungen, Modell-Leiste,
                        Sprach-Panel; workflow/: Builder, Fläche, Panels je Baustein, Lauf-Ansicht;
                        ablauf/: Ablauf-Baum für Lauf-Ansicht und Chat; instructions/: Editor, Dateibaum, Import;
                        agent/: Agenten-Formular, Leiste „Hinzufügen“, Regeln je Tool, Markdown, Import)
  sprache/              Mikrofon, Wiedergabe und Gesprächslogik des Sprach-Panels
  stil.css              dunkles Design, alle Farben als Variablen oben
  live/                 Live-Ereignisse vom Server (eine gemeinsame Verbindung für alle Übersichts-Hinweise)
gemeinsam/              Typen und Logik, die Server und Oberfläche teilen (z. B. lesbare Argumente in Postfach und Tool-Karten)
  markdown/             Kopf (Frontmatter) und Abschnitte einer Markdown-Datei, für Server und Editor
  workflow/             Kern des Workflow-Moduls für beide Seiten: Datenmodell, Bausteinkatalog, Prüfung, Ergebnis-Schemas
mcp/                    MCP-Server, je einer pro Unterordner (Stellvertreter, ADT, Outlook)
pruefpaket/             Phase 0: Prüfung von Copilot und ADT auf dem Firmenrechner
docs/                   Planung, Entscheidungen, offene Fragen
daten/                  Datenbank, Standard-Workspace, Standard-Instructions- und -Workflow-Ordner, Sprachmodelle (wird angelegt, nicht im Repo)
```

## Pakete für Nexus

Neben den Paketen aus `package.json` lädt npm plattformabhängige Pakete. Unter Windows:
`@github/copilot-sdk-win32-x64`, `@rolldown/binding-win32-x64-msvc`,
`lightningcss-win32-x64-msvc`.

Neu in Schritt 4 (Markdown im Chat): `marked` 18.2.1, `dompurify` 3.4.18 und dessen Abhängigkeit
`@types/trusted-types` 2.0.7. Neu in Phase 3 (ADT): `abap-adt-api` 10.0.0 und `playwright-core`
1.65.0 – beide kamen schon mit dem Prüfpaket über Nexus. Phase 4 (Workflows) braucht keine neuen Pakete.
Neu für den Workflow-Builder (reines JavaScript, keine Plattformpakete): `@xyflow/react` 13.0.3 mit
`@xyflow/system` 1.0.1, `zustand` 5.1.0, `classcat` 5.0.5, `react-compiler-runtime` 1.0.0, `d3-color`
3.1.1, `d3-dispatch` 3.0.2, `d3-drag` 3.0.1, `d3-ease` 3.0.2, `d3-interpolate` 3.0.2, `d3-selection`
3.0.1, `d3-timer` 3.0.2, `d3-transition` 3.0.2, `d3-zoom` 3.0.1 und die Typen `@types/d3-color` 3.1.3,
`@types/d3-drag` 3.0.7, `@types/d3-interpolate` 3.0.4, `@types/d3-selection` 3.0.13,
`@types/d3-transition` 3.0.9, `@types/d3-zoom` 3.0.9.
Neu fürs Sprechen: `sherpa-onnx-node` 1.13.8 und unter Windows `sherpa-onnx-win-x64` 1.13.8 (rund
23 MB, bringt die fertige Bibliothek mit). Bewusst nicht 2.x: Dort fehlt die Aussprache für Piper-Stimmen.
Der Outlook-MCP braucht keine neuen Pakete (COM über das mitgelieferte Windows PowerShell).
