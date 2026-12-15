# ABAP-HARNESS

Plattform zum Anlegen, Verwalten und Betreiben von KI-Agenten über das GitHub Copilot SDK.
Zielbild: ein Agenten-Team, das Jira-Tickets verwaltet, Dokumentation schreibt, Reviews macht,
den Gesamtüberblick behält und selbständig ABAP im SAP-Entwicklungssystem entwickelt.

## Aktueller Stand

**Phase 1 läuft (seit 2026-11-13).** Phase 0 ist abgeschlossen (Prüfpaket auf dem
Firmenrechner erfolgreich). Phase 1, Schritte 1 und 2 (MCP-Server, Tool-Gateway) sind am
Firmenrechner abgenommen (Schritt 2 und 3 am 2026-11-24). Nach der Abnahme von Schritt 3 umgebaut:
Freigaben im Chat, der Agent wartet im Tool-Aufruf auf David (E-52, E-54); Postfach nur für
Workflows – am 2026-11-24 am Firmenrechner nachgeprüft, alles in Ordnung. **Schritt 4 ist gebaut
(2026-11-25)**: Agentenverwaltung (Agent im Chat wechselbar, jeder Chat läuft für sich – E-61),
Instructions/Skills, Verbrauchsanzeige, Einrichtungsseite, Markdown, Änderungswunsch in der Karte.
Abnahme am Firmenrechner nach der Checkliste in 08-phase-1.md, „Abnahme Schritt 4“, steht aus.
**Phase 2 übersprungen (E-62). Phase 3 gestartet (2026-11-25)**: ADT-MCP unter `mcp/adt/`,
eingebaut und in der App konfigurierbar, Anmeldung nur per SSO (E-63), mit Übungssystem statt SAP –
Stand und Abnahme-Checkliste in [docs/09-phase-3.md](docs/09-phase-3.md). Am Firmenrechner bestätigt
(2026-11-25): SSO-Anmeldung, Anlegen, Speichern, Aktivieren (nach zwei Korrekturen, siehe „Befunde“).
Seit 2026-11-27 im Chat: Vergleich vorher/nachher nebeneinander und „Rückgängig“ bzw. „Objekt
löschen“ (E-64, E-65). Offen: Abnahmepunkte 8–13 und 15–17 (09-phase-3.md).
**Phase 4 gebaut (2026-11-27)**: Workflows (feste Abläufe aus Tool-, KI- und Steuerschritten,
JSON-Dateien im Workflow-Ordner, Start manuell/durch Agent/Zeitplan, Postfach freigeschaltet,
E-66 bis E-72) – Stand und Abnahme-Checkliste in [docs/10-phase-4.md](docs/10-phase-4.md).
**Sprechen gebaut (2026-11-27)**: Voice Agent „Sprachassistent“ auf eigener Seite, nur reden, ohne
Tools; Erkennung und Stimme lokal über sherpa-onnx 1.13.8 (Parakeet v3, Piper Thorsten), Antworten
über Copilot mit wählbarem Modell (E-73 bis E-78) – Stand und Abnahme in
[docs/11-sprechen.md](docs/11-sprechen.md). Hier mit echten Modellen und Chrome getestet.
**Workflows radikal vereinfacht (2026-12-03)**: grafischer Builder mit genau fünf Bausteinen –
Start, Input, Agent, Orchestrator, Output (E-82 bis E-89). Fachliche Arbeit nur über Agenten und ihre
Tools; Orchestrator beauftragt Agenten selbst (`agent_beauftragen`, Höchstzahl Aufträge);
Stapelverarbeitung als Option an Agent/Orchestrator (Teilausführungen, begrenzte Parallelität, nur
die betroffene wartet auf Freigaben); Freigaben bleiben Plattformfunktion, Ablehnen lässt den Agenten
reagieren; Fortsetzen nach Neustart ohne doppelte Tool-Ausführung. Tool-/Bedingungs-/Schleifen-
Bausteine, Tool-Verwaltung und Ausdrücke aus dem Builder vom 2026-12-01 sind zurückgebaut; alte
Workflow-Dateien erscheinen als „nicht kompatibel“. **Am selben Tag ausgebaut (E-90, E-91)**:
Benachrichtigungen (Windows über Edge, Zähler in der Navigation), fehlgeschlagene Stapel-Elemente
wiederholen, Probelauf (jedes verändernde Tool nur mit Freigabe), **Orchestrator als Fähigkeit von
Agenten** („Darf beauftragen“ auf der Agenten-Seite, `agent_beauftragen` auch im Chat,
`server/beauftragung/`). **Ablauf-Baum und Abbrechen gebaut (2026-12-07, E-92, E-93)**: Lauf-Ansicht und
Chat zeigen live als Baum, welcher Agent was tut (Aufträge, Tool-Aufrufe, Rückfragen, Unter-Läufe;
`server/ablauf/`, `oberflaeche/komponenten/ablauf/`); Abbrechen je Auftrag (Orchestrator macht weiter),
Element, Baustein („Anhalten“, fortsetzbar) und Lauf. Vorschläge V-26 bis V-37 und Frage W3 offen. Stand und
Abnahme in [docs/12-workflow-builder.md](docs/12-workflow-builder.md). Gemeinsamer Kern für Server
und Oberfläche unter `gemeinsam/workflow/`.
**Lücken geschlossen (2026-12-07, E-94 bis E-101)**: Postfach lesbar (Darstellung je Typ, Filter, Suche),
Übergabenotiz bei verlorener Sitzung, Instructions/Skills löschen und umbenennen, Verbrauch live,
**Arbeitsordner je Aufgabe** (`<workspace>/aufgaben/<id>`, Platzhalter `{workspace}` für MCP-Server),
**MCP über HTTP/SSE**, alte Freigabewege (`auf_freigabe_warten`) ausgebaut, **SAP-Anmeldung im
Hintergrund** (eigenes Edge-Profil, Zertifikat automatisch), **Dateien fast aller Art** im Chat und in
Workflows (`server/dateien/`). Vorschläge V-38 bis V-44 offen. **Am Abend nachgebessert (E-102 bis
E-106)**: Tool-Karten im Chat lesbar wie das Postfach, **PDF komplett raus** (`unpdf` entfernt),
Arbeitsordner gehen beim Löschen eines Chats mit, Kopier-Icon an
Antworten und Workflow-Ergebnissen. Verzweigen, Suche und Export für später gemerkt. Stand und
Abnahme in [docs/13-luecken-geschlossen.md](docs/13-luecken-geschlossen.md).
**Neue Oberfläche (2026-12-08, E-107 bis E-113)**: dunkles Design wie Claude/ChatGPT, Seitenleiste mit
allen Chats; Chat in **Runden** (leise Prozess-Zeile mit aktueller Aktion, aufklappbar; Antwort groß),
Code-Änderungen je Objekt unter der Antwort mit **Keep/Undo** (Keep speichert und aktiviert, auch
Entwürfe; `mcp/adt/behalten.ts`), **Fragedialog** (`rueckfrage_stellen` mit `fragen`), Modell/Thinking
Effort (Regler)/Context Window (Umschalter) unter dem Eingabefeld; **Sprechen im Chat** statt eigener
Seite – der Sprachassistent gibt Arbeit an den Agenten des Chats weiter und sagt Ergebnisse an
(`server/sprache/sprach-werkzeuge.ts`). UI-Code unter `oberflaeche/komponenten/chat/`. Vorschläge V-45
bis V-52 offen. **Keine versteckten Funktionen (E-114)**: Werkzeug-Aufrufe und Meldungen des
Sprachassistenten im Panel, sein fest Eingebautes auf der Agenten-Seite, Hinweise der App unter der
Nachricht – alles, was die App von sich aus tut oder mitschickt, muss sichtbar sein. **Nachgebessert
(E-115, E-116)**: Modell im Chat gilt auch für neue Chats; das Modell des Agenten nur, wenn er beauftragt
wird (Sprachassistent, Orchestrator, Workflow – `server/chat/modell-regel.ts`); Sprachassistent kann den
Agenten wechseln; erster ADT-Aufruf scheiterte (tote Verbindung zur App) – Wiederholen im ADT-MCP. **Am Abend (E-117,
E-118)**: Orchestratoren lassen sich verschachteln (nur Kreise gesperrt, im Chat und im Workflow);
der Sprachassistent hat „Darf beauftragen“ und erteilt Aufträge, ohne zu warten (Ergebnis als Meldung);
Sprechpause verlor Gesagtes – jetzt geht Unbeantwortetes mit der nächsten Äußerung mit. Fragen W3, N4.
**Unter-Chats und Titel (2026-12-10, E-119 bis E-123)**: beauftragte Agenten als einklappbare Unter-Chats
in der Seitenleiste (`oberflaeche/komponenten/ChatListe.tsx`, nur lesen), Chats laufen beim Wechseln
sichtbar weiter (Live-Stand vom Server, `server/chat/live-stand.ts`; Entwurf je Chat), roter Punkt bei
wartenden Agenten, Agent-Auswahl unter dem Eingabefeld, Chat-Titel von Copilot (`session.title_changed`).
Vorschläge V-53 bis V-57 offen. **Am Abend (E-124)**: Agent- und Modellauswahl als eigene Liste im
App-Design (`oberflaeche/komponenten/Auswahl.tsx`) statt `<select>`; beim Überfahren eines Modells
Preise je 1M Tokens (Input, Output, Cache). Stand und Abnahme in [docs/14-oberflaeche-neu.md](docs/14-oberflaeche-neu.md).
**Projekte (2026-12-10, E-125 bis E-131)**: Thema mit eigenen Chats und Gedächtnis aus Markdown-Dateien
(`<workspace>/projekte/<id>`: `PROJEKT.md` geht ganz in jede Sitzung, dazu `entscheidungen.md`,
`offene-fragen.md`, `sap-objekte.md`, `notizen/`, `quellen/`) – wie `CLAUDE.md` hier. Umschalter
„Chats | Projekte“ in der Seitenleiste, Projekt-Chats aufklappbar darunter; Instructions je Projekt für alle
Agenten; vier Projekt-Werkzeuge (je Agent schaltbar, schreiben ohne Freigabe); Keep trägt das Objekt ohne KI
in `sap-objekte.md` ein (E-130); Links nur in der Beschreibung, eigene Link-Liste ausgebaut (E-131); „Stand sichern“ im Chat (`server/projekte/`,
`oberflaeche/seiten/ProjektSeite.tsx`). Vorschläge V-58 bis V-63, Frage P1. Stand und Abnahme in
[docs/15-projekte.md](docs/15-projekte.md).
**Geplante Aufgaben (2026-12-13, E-132 bis E-138)**: ein Prompt mit Agent, Modell, optional Projekt und
Zeitplan (einmalig, Uhrzeit an Wochentagen, Intervall); nur solange die App läuft, ohne Nachholen. Jeder
Lauf ist ein eigener Chat (Herkunft `geplant`), der nicht bei den Chats steht, nur auf der Seite „Geplante
Aufgaben“ (Liste links, Feed der Ausgaben rechts, „Öffnen“ zum Weiterschreiben). Freigaben warten im
Postfach, Ablehnen lässt den Agenten weitermachen (`server/geplant/`, Zeitsteuerung jetzt
`server/zeitsteuerung/`). Vorschläge V-64 bis V-75, Frage G1. **Am Abend umgebaut (E-153 bis E-155)**: Seite ohne Seitenleiste, mittig alle Aufgaben
mit rotem Punkt und Zähler neuer Ausgaben (auch in der Navigation), Klick zeigt alle Läufe; Freigaben im Chat des Laufs oder
im Postfach; **Tools je Aufgabe wegnehmen** (gelten im Lauf wie „verbieten“, `gesperrt` im Tool-Gateway). Vorschläge V-110
bis V-114 offen. **Aufgeräumt (2026-12-14, E-165)**: nur Oberfläche – ohne Erklärtexte, Kopf mit Ausführen/Stift/„⋯“, Läufe als
Karten wie im Postfach (`oberflaeche/komponenten/geplant/`). Stand und Abnahme in [docs/16-geplante-aufgaben.md](docs/16-geplante-aufgaben.md).
**Agenten, Instructions & Skills aufgeräumt (2026-12-14, E-156)**: nur Oberfläche – keine Erklärtexte mehr (Tooltips),
Agent bekommt „Werkzeuge“ (MCP-Server, Workflows, Projekt-Werkzeuge), hinzufügen über die Leiste rechts, seltene
Aktionen im „⋯“-Menü (`oberflaeche/komponenten/agent/`, `MehrMenue.tsx`).
**Chat ausgebaut (2026-12-14, E-157 bis E-160)**: Freigabe-Karte kompakt (eine Zeile, Details aufklappbar,
`chat/FreigabeKarte.tsx`); **Ablehnen bricht nicht mehr ab** – der Agent macht ohne den Schritt weiter (auch im
Chat, Stopp hält an); Werkzeuge `datei_bereitstellen` (Download-Karte unter der Antwort) und `plan_setzen`; **Word, Excel und PowerPoint
erzeugen** (`word_erstellen` aus Markdown, `excel_erstellen`, `powerpoint_erstellen` mit Folien aus Markdown, ohne neues Paket, E-161, E-169);
**Spalte rechts im Chat** (Knopf oben rechts; anfangs zu, geht auf, sobald der Agent etwas hineinbringt, E-170): Plan, geänderte Dateien (Stand vor dem Schreiben in `datei_staende`,
`server/dateien/datei-staende.ts`), ABAP-Objekte, Downloads, Agenten, Angehängtes, Projekt, Kontext; Klick öffnet
die Großansicht über dem Chat mit Vorher | Vergleich | Nachher (`chat/ChatSpalte.tsx`, `chat/GrossAnsicht.tsx`).
**Eingebaute Werkzeuge (E-162)**: `rueckfrage_stellen`, `plan_setzen`, `datei_bereitstellen`, Word/Excel/PowerPoint und
Projekt-Werkzeuge hat jeder Agent; auf der Agenten-Seite als zugeklappte Zeile „Eingebaute Werkzeuge“ mit Regel je Tool
(Erlauben voreingestellt, `regeln: eingebaut/<tool>`, `projekt-tools:` entfällt; `gemeinsam/eingebaut.ts`,
`server/gateway/eingebaute-werkzeuge.ts`). **Agenten-Seite ohne Doppeltes (E-163)**: zuordnen nur über die Leiste rechts
(MCP-Server/eingebaute Werkzeuge aufklappbar, Tools an/aus = Verbieten), Mitte nur Werkzeuge mit Freigabe-Regeln;
Skill-Dateien als Balken rechts.
**Seite „Einrichtung“ entfernt (E-171)** samt Prüfungen und Aufräumen alter Arbeitsordner.
**Orchestrator-Chat (E-172, E-173)**: beauftragte Agenten in der Spalte aufklappbar (zeigen die Spalte ihres Unter-Chats,
`chat/UnterSpalte.tsx`); ABAP-Änderungen der Beauftragten mit Keep/Undo auch unter der Antwort des Orchestrators
(`auftrag_ende.aenderungIds`, Entwürfe mit `aufgabeId`).
Vorschläge V-115 bis V-120, V-122 bis V-129 offen. Stand und Abnahme in [docs/20-chat-spalte.md](docs/20-chat-spalte.md).
**Postfach neu (2026-12-14, E-164)**: Reiter Offen | Meldungen | Fertig | Erledigt, Quelle als farbige Marke (geplante
Aufgabe/Workflow), Kontext je Eintrag aus dem Verlauf (Agent, Anlass, Auftrag, Tools davor; `server/postfach/kontext.ts`),
fertige Läufe geplanter Aufgaben im Postfach (`oberflaeche/komponenten/postfach/`). Offene Rückfragen dort und in der Workflow-Lauf-Ansicht
mit dem Fragedialog samt Vorschlägen zum Anklicken (E-166, `chat/FrageDialog.tsx` mit `eingebettet`). Stand und Abnahme in
[docs/21-postfach.md](docs/21-postfach.md).
**MCP-Seite neu und zwei Freigabe-Regeln (2026-12-14, E-167, E-168)**: MCP-Seite und Agenten-Liste getrennt in
**Eingebaut | Hinzugefügt** („+“ öffnet bei MCP den Editor für `mcp.json`), Server-Ansicht clean (`oberflaeche/komponenten/mcp/`);
je Tool **zwei Regeln: Chat und Aufgabe/Workflow** (geplante Aufgaben, Workflows und dort beauftragte Agenten; fehlt etwas,
gilt der Chat; `regeln-hintergrund:` in der Agenten-Datei, `gemeinsam/regeln.ts`, `umgebungDer` in `aufgaben.ts`). Stand
und Abnahme in [docs/22-mcp-und-zwei-regeln.md](docs/22-mcp-und-zwei-regeln.md).
**MCP-Server in `mcp.json` (2026-12-13, E-139)**: eigene Server stehen in `daten/mcp.json` im Format von
GitHub Copilot (`"servers": { … }`), Editor auf der Seite MCP-Server; nicht mehr in der Datenbank (Tabelle
`mcp_server` wird beim ersten Start übernommen und gelöscht). ADT bleibt eingebaut, Tools nur im Speicher
(`server/mcp/server-liste.ts`, `mcp-datei.ts`). Vorschläge V-76 bis V-81 offen.
**Instructions & Skills neu (2026-12-13, E-140 bis E-144)**: zwei Modi – „Editor“ (Kopf als Formular, Abschnitte
als Karten, Bausteine; Kern in `gemeinsam/markdown/`, UI unter `oberflaeche/komponenten/instructions/`) und
„Markdown“; Skills mit Dateibaum (`scripts/`, `references/`, `assets/`), Import/Export einzeln (ZIP, `.md`,
Ordner); Agenten lesen die Ordner ihrer Skills; Werkzeug `skript_ausfuehren` (Node/PowerShell ohne Shell, Regel
unter Schlüssel `skills`, voreingestellt Freigabe; `server/instructions/`). Vorschläge V-82 bis V-89 offen. Stand und
Abnahme in [docs/17-skills-editor.md](docs/17-skills-editor.md).
**Agenten als Dateien (2026-12-13, E-145 bis E-148)**: jeder Agent ist `<Instructions-Ordner>/agents/<id>.agent.md` im
Format von GitHub Copilot (Eclipse, VS Code) mit Zusatzangaben dieser App; **Regeln je Tool stehen mit in der Datei**
(`regeln:`), nicht mehr in der Datenbank (Tabellen `agenten`, `tool_regeln` beim ersten Start übernommen und gelöscht,
Verweise ziehen mit). Import/Export einzeln (Import behält nur Bekanntes und meldet den Rest), Agenten-Seite mit
„Formular | Markdown“ und Feld Beschreibung (`server/agenten/`). Vorschläge V-90 bis V-98, Frage A1. Stand und Abnahme in
[docs/18-agenten-als-dateien.md](docs/18-agenten-als-dateien.md).
**Einrichter und Projektseite neu (2026-12-15, E-174, E-175)**: eingebauter Agent „Einrichter“ legt im Chat Skills,
Instructions, Agenten und geplante Aufgaben an (keine Workflows; schreiben mit Freigabe) – **nur David spricht ihn an**,
kein Orchestrator, Workflow, Zeitplan oder Sprachassistent (`nurDirekt` in `gemeinsam/einrichter.ts`, `server/einrichter/`).
Projektseite wie ein Chat mit **Leiste rechts** (Gedächtnis, Notizen, Quellen, Projekt; `projekt/ProjektSpalte.tsx`).
Vorschläge V-130 bis V-135 offen (in 06-entscheidungen.md).
**Outlook-MCP (2026-12-13, E-149 bis E-152)**: zweiter eingebauter Server neben ADT (`mcp/outlook/`, `server/outlook/`),
klassisches Outlook über COM per Windows-PowerShell-Brücke (`outlook.ps1`, Named Pipe), nur das eigene Postfach; 22 Tools
für Mails (auch `entwurf_erstellen`, `mail_senden`), Kalender, Einladungen, freie Zeiten, Aufgaben – ohne Regel alle auf
Freigabe. Übungspostfach als Standard (MCP-Server → Outlook). `outlook.ps1` hier weder ausgeführt noch geparst. Vorschläge
V-99 bis V-109 offen. Stand und Abnahme in [docs/19-outlook.md](docs/19-outlook.md).
Stand, Erkenntnisse und bekannte Lücken in
[docs/08-phase-1.md](docs/08-phase-1.md).
Aufbau des Codes: [README.md](README.md).

**Wichtige Randbedingung:** Gebaut wird auf Davids Privatrechner – hier gibt es kein SAP, kein
Jira, kein Confluence und keine Firmen-Copilot-Lizenz. Betrieben wird auf dem Firmenrechner
(Windows, dort kein Claude, npm über Nexus). Übertragung hin als ZIP ohne `node_modules`,
Rückmeldungen als Handyfotos oder QR-Text. SAP-Anbindungen können hier nicht getestet werden.
Das Copilot SDK würde hier technisch über Davids privaten GitHub-Login laufen – **das ist
untersagt (E-40). Hier keine echten Copilot-Sitzungen starten**, auch nicht das Prüfpaket mit
`pruefen:copilot` oder `pruefen` ausführen. Getestet wird nur gegen die simulierte Laufzeit.
Siehe [docs/07-roadmap.md](docs/07-roadmap.md) und [docs/08-phase-1.md](docs/08-phase-1.md).

## Einstieg für neue Chats

Zuerst diese Dateien lesen, in dieser Reihenfolge:

1. [docs/01-vision.md](docs/01-vision.md) – Ziel, Rahmenbedingungen, was gegeben ist
2. [docs/06-entscheidungen.md](docs/06-entscheidungen.md) – was entschieden ist (und was nur Vorschlag ist)
3. [docs/05-offene-fragen.md](docs/05-offene-fragen.md) – was noch geklärt werden muss
4. Bei Bedarf: [02-architektur](docs/02-architektur.md), [03-adt-integration](docs/03-adt-integration.md),
   [04-freigabe-postfach](docs/04-freigabe-postfach.md), [07-roadmap](docs/07-roadmap.md),
   Stand je Phase: [08-phase-1](docs/08-phase-1.md), [09-phase-3](docs/09-phase-3.md), [10-phase-4](docs/10-phase-4.md),
   [11-sprechen](docs/11-sprechen.md), [12-workflow-builder](docs/12-workflow-builder.md),
   [13-luecken-geschlossen](docs/13-luecken-geschlossen.md), [14-oberflaeche-neu](docs/14-oberflaeche-neu.md),
   [15-projekte](docs/15-projekte.md), [16-geplante-aufgaben](docs/16-geplante-aufgaben.md),
   [17-skills-editor](docs/17-skills-editor.md), [18-agenten-als-dateien](docs/18-agenten-als-dateien.md),
   [19-outlook](docs/19-outlook.md), [20-chat-spalte](docs/20-chat-spalte.md), [21-postfach](docs/21-postfach.md),
   [22-mcp-und-zwei-regeln](docs/22-mcp-und-zwei-regeln.md)

## Referenzcode

[pruefpaket/src/](pruefpaket/src/) ist auf dem Firmenrechner erfolgreich gelaufen und zeigt, wie
die Schnittstellen wirklich zu benutzen sind. Vor dem Bau der Anbindungen dort nachlesen statt
neu zu raten:

- `schritte-copilot.js` – Copilot SDK: Sitzung, eigene Tools, MCP-Server, `onPermissionRequest`,
  `onPreToolUse`, `resumeSession`
- `schritte-sap.js` – `abap-adt-api` mit Cookie-Sitzung: anlegen, Syntaxprüfung, sperren,
  speichern, aktivieren, Unit-Test, löschen
- `cookie.js` – SAP-Cookie über Edge holen
- `mini-mcp.js` – kleinster MCP-Server ohne Abhängigkeiten (Vorlage für Stellvertreter-Server)

Die installierten Pakete unter `pruefpaket/node_modules` enthalten README und Typen des SDK
(`@github/copilot-sdk/README.md`, `dist/types.d.ts`) – das ist die maßgebliche Doku.

## Vorgaben für den Code (David, 2026-11-13)

- **Sauber nach Ordnern gegliedert**, logisch nach Themen. Beispiel: ein Ordner `mcp/` mit je
  einem Unterordner pro MCP-Server.
- **Datei- und Ordnernamen möglichst deutsch** (z. B. `einstellungen.ts`, `seiten/ChatSeite.tsx`).
  Ausnahmen nur, wo Werkzeuge feste Namen verlangen (`package.json`, `vite.config.ts`,
  React-Hooks beginnen mit `use…`).
- **Lesbar und nicht zu kompliziert**: kurze Dateien mit einer Aufgabe, klare Namen, kein
  Framework-Zauber, keine unnötigen Abstraktionen. Kommentare erklären das Warum.
- Bezeichner im Code ebenfalls deutsch, soweit es lesbar bleibt.

## Arbeitsregeln

- Sprache mit David: Deutsch.
- Stack (festgelegt): Node.js, TypeScript, React.
- Planungsdokumente aktuell halten: Beantwortet David eine Frage, wandert sie aus
  `05-offene-fragen.md` als Entscheidung nach `06-entscheidungen.md`, und die betroffenen
  Fachdokumente werden angepasst.
- Vorschläge von Claude sind als „Vorschlag" markiert, bis David sie bestätigt.
