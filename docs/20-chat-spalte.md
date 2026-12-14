# 20 – Freigabe kompakt, Ablehnen ohne Abbruch, Downloads, Spalte rechts im Chat

Status: **gebaut am 2026-12-14, hier mit Tests und einer Probe-Instanz im Simulationsmodus (Chrome) geprüft.
Mit echtem Copilot nicht geprüft (E-40) – die Abnahme am Firmenrechner steht aus, Checkliste unten.**
Grundlage: Auftrag David vom 2026-12-14, Entscheidungen E-157 bis E-162, Vorschläge V-115 bis V-120 und V-122 bis V-126.

## Was neu ist

### Freigabe-Karte kompakt (E-157)

- Eine Zeile: Schild, Tool, Kurzfassung (worum es geht), rechts **Ändern · Ablehnen · Erlauben**.
- Was der Agent senden will, steht **zugeklappt** darunter – Klick auf die Zeile öffnet „Gesendet“.
- Kein Hinweistext mehr unter den Knöpfen. „Ändern“ öffnet ein Feld für den Änderungswunsch (Enter schickt, Esc
  schließt); das normale Eingabefeld geht weiterhin auch.
- Nach der Entscheidung verschwindet die Karte. Im Prozess (aufklappen) steht die Freigabe mit Status und, wieder
  aufklappbar, **Gesendet** und **Ergebnis** – was hin- und was zurückging.
- Code: [FreigabeKarte.tsx](../oberflaeche/komponenten/chat/FreigabeKarte.tsx). Die Postfach-Karte zeigt offene
  Freigaben im Chat nicht mehr (Prop `imChat` ausgebaut).

### Ablehnen bricht nicht mehr ab (E-158)

- Im Chat wie im Workflow, bei Aufträgen und geplanten Aufgaben: Der Agent bekommt als Ergebnis seines Aufrufs
  „abgelehnt, nicht ausgeführt, nicht wiederholen, ohne diesen Schritt weitermachen und am Ende sagen, was fehlt“.
  Er arbeitet also weiter und gibt eine Antwort.
- Ebenso eine nicht beantwortete Rückfrage („Nicht beantworten“ bzw. „Verwerfen“ im Fragedialog).
- Anhalten geht nur noch über **Stopp** (bzw. Chat löschen) – das verwirft wartende Aufrufe und hält die Sitzung an.
- Nach einem Neustart (niemand wartet mehr im Aufruf) setzt Ablehnen im Postfach den Agenten mit dieser Nachricht
  fort; nur bei Workflows ohne wartenden Agenten endet die Aufgabe wie bisher.
- Der Hinweis im Systemprompt sagt jetzt „mach ohne diesen Schritt weiter“ statt „hör auf“.
- Code: `server/gateway/gateway.ts`, `server/chat/chat-dienst.ts` (`entscheide`), `server/postfach/postfach-dienst.ts`.

### Dateien bereitstellen (E-159)

- Neues Werkzeug **`datei_bereitstellen`** für jeden Agenten: Der Agent legt eine Datei in seinem Arbeitsordner an
  (Markdown, CSV, Text, Quelltext, JSON …) und stellt sie damit bewusst bereit. Unter seiner Antwort erscheint eine
  **Download-Karte** (Name, Größe), rechts in der Spalte unter „Downloads“.
- Nur Dateien im Arbeitsordner; Download über `GET /api/aufgaben/:id/arbeitsdatei?pfad=…`.
- Code: [plattform-tools.ts](../server/postfach/plattform-tools.ts), `Downloads` in
  [Verlauf.tsx](../oberflaeche/komponenten/Verlauf.tsx).

### Word, Excel und PowerPoint erzeugen (E-161, E-169)

- **`word_erstellen`** (`pfad`, `inhalt` als Markdown, optional `titel`): Überschriften, Absätze mit fett/kursiv/Code/Links,
  Aufzählungen (auch verschachtelt und nummeriert), Tabellen mit Kopfzeile, Codeblöcke, Zitate, Trennlinien → `.docx`.
- **`excel_erstellen`** (`pfad`, `blaetter: [{ name, zeilen }]`): erste Zeile ist Kopfzeile (fett, fixiert, Filter),
  Zahlen bleiben Zahlen, Text mit führender Null (Kundennummern) bleibt Text; Zeilen auch als Objekte → `.xlsx`.
- **`powerpoint_erstellen`** (`pfad`, optional `titel` und `untertitel` → Titelfolie, `folien: [{ titel, inhalt }]`): Inhalt
  als Markdown – Aufzählungen und nummerierte Listen (auch eingerückt), Absätze, `###` Zwischenüberschriften, Tabellen,
  Codeblöcke, Zitate, fett/kursiv/Code. Folie ohne Inhalt = Abschnittsfolie. 16:9, schlichtes Design (dunkelblauer Titel
  mit Akzentlinie); die Schriftgröße wird je Folie geschätzt (24 bis 12 pt), damit alles passt. Ohne Bilder und
  Sprechernotizen ([powerpoint-schreiben.ts](../server/dateien/powerpoint-schreiben.ts)).
- Alle schreiben in den Arbeitsordner, ergänzen die Endung und stellen die Datei **gleich bereit** (Download-Karte).
  Die Großansicht zeigt den ausgelesenen Text.
- Ohne neues Paket: eigenes Schreiben von Office Open XML über das vorhandene ZIP
  ([word-schreiben.ts](../server/dateien/word-schreiben.ts), [excel-schreiben.ts](../server/dateien/excel-schreiben.ts),
  [office-werkzeuge.ts](../server/dateien/office-werkzeuge.ts)). Hier geprüft: alle XML-Teile wohlgeformt,
  macOS-`textutil` liest das Word-Dokument, die Quick-Look-Vorschau zeigt die Folien; **in Word, Excel und PowerPoint
  selbst nicht geöffnet** (hier nicht installiert). Die Vorschau von macOS setzt Aufzählungszeichen weiter links als
  PowerPoint – das ist eine Eigenheit der Vorschau.

### Eingebaute Werkzeuge auf der Agenten-Seite (E-162)

- Jeder Agent hat `rueckfrage_stellen`, `plan_setzen`, `datei_bereitstellen`, `word_erstellen`, `excel_erstellen` und
  (nur in Projekt-Chats) `projekt_lesen`, `projekt_suchen`, `projekt_schreiben`, `projekt_ersetzen`.
- Agenten-Seite (seit E-163): In der **Leiste rechts** unter „Eingebaut“ ein aufklappbarer Eintrag, darunter jedes Tool
  mit Haken an/aus – aus = Regel **Verbieten**, das Werkzeug fehlt dann in der Sitzung. Genauso klappen dort die
  MCP-Server auf. In der Mitte unter „Werkzeuge“ eine zugeklappte Zeile „Eingebaute Werkzeuge“ mit der Regel für alle
  und je eingeschaltetem Tool: voreingestellt **Erlauben**, **Freigabe** lässt den Aufruf auf David warten, **Melden**
  legt das Ergebnis ins Postfach.
- Probelauf eines Workflows: `projekt_schreiben`, `projekt_ersetzen`, `word_erstellen`, `excel_erstellen` brauchen eine
  Freigabe (wie verändernde MCP-Tools).
- In der Datei: `regeln:` mit `eingebaut/<tool>` (Server-Schlüssel `eingebaut` ist für MCP-Server gesperrt). Die frühere
  Liste `projekt-tools:` wird beim Lesen zu Regeln und verschwindet beim nächsten Speichern.
- Code: [gemeinsam/eingebaut.ts](../gemeinsam/eingebaut.ts), [gateway/eingebaute-werkzeuge.ts](../server/gateway/eingebaute-werkzeuge.ts),
  Regel im [gateway.ts](../server/gateway/gateway.ts), Zeile in [AgentFormular.tsx](../oberflaeche/komponenten/agent/AgentFormular.tsx).

### Spalte rechts im Chat (E-160)

Knopf oben rechts im Chat (Zahl = geänderte Dateien). **Anfangs zu (E-170)**: Die Spalte öffnet sich von selbst, sobald
der Agent etwas hineinbringt – Plan, geänderte Datei, ABAP-Objekt oder Entwurf, Download, beauftragter Agent –, auch beim
Öffnen eines Chats, der so etwas schon hat, und wieder, wenn nach dem Zuklappen Neues dazukommt. Kontext, Verbrauch,
Projektgedächtnis und Angehängtes öffnen sie nicht. Abschnitte erscheinen nur, wenn sie etwas enthalten:

| Abschnitt | Inhalt | Klick |
|---|---|---|
| Plan | Liste des Agenten (Werkzeug **`plan_setzen`**), abgehakt, laufender Schritt dreht sich | – |
| Dateien | Alle Dateien, die der Agent in diesem Chat angelegt oder geändert hat, mit +/− bzw. „neu“, „gelöscht“ | Großansicht |
| ABAP-Objekte | Alle Änderungen des ADT-MCP im Chat, je Objekt, mit Status (neu, geändert, behalten …), dazu Entwürfe | Großansicht |
| Downloads | Bereitgestellte Dateien | Herunterladen |
| Agenten | Beauftragte Agenten mit Status, je Unter-Chat eine Zeile (E-172) | Aufklappen; Symbol „Chat öffnen“ |
| Angehängt | Was David hochgeladen hat | Herunterladen |
| Projekt | Gedächtnis und Quellen des Projekts (nur Projekt-Chats) | Großansicht |
| Kontext | Füllstand des Context Windows (Copilot `session.usage_info`), Tokens und Credits des Chats | – |

**Großansicht** legt sich über den Chat (Seitenleiste und Spalte bleiben): oben **Vorher | Vergleich | Nachher**,
bei mehreren Teilen (Klasse, Testklasse …) die Teile daneben, Herunterladen, ✕ bzw. Esc schließt. Gibt es nur
eine Seite (neue Datei, Projektdatei), steht nur der Inhalt da.

So entstehen die Dateistände: Bevor der Agent mit den Datei-Werkzeugen von Copilot schreibt, merkt sich die App
den Stand der Datei (einmal je Datei und Chat, Tabelle `datei_staende`). Gemeldet wird das an zwei Stellen –
in der Berechtigungsprüfung (`kind: "write"`) und im Hook `onPreToolUse` für Werkzeuge wie `create`/`edit`/
`str_replace_editor`/`apply_patch`. Nachher ist immer der Stand jetzt auf der Platte. Dateien bis 2 MB als Text;
größere oder binäre zählen ohne +/−. Geht mit dem Chat.

**Beauftragte Agenten aufklappen (E-172)**: Aufgeklappt steht unter dem Agenten, was die Spalte in seinem Unter-Chat
zeigt – Plan, Dateien, ABAP-Objekte, Downloads, seine eigenen Agenten (wieder aufklappbar), Kontext. Geladen wird beim
Aufklappen und danach neu, sobald ein beauftragter Agent etwas tut (wie der Ablauf-Baum). Der Unter-Chat selbst öffnet
sich über das Chat-Symbol, das beim Überfahren der Zeile erscheint.

**Keep/Undo im Chat des Orchestrators (E-173)**: Ändert ein beauftragter Agent ABAP, trägt das Ende seines Auftrags die
Änderungssätze mit (`auftrag_ende.aenderungIds`, verschachtelt bis oben durchgereicht). Der Orchestrator-Chat zeigt sie
unter seiner Antwort mit Keep/Undo und rechts unter „ABAP-Objekte“; Entwürfe (geändert, nicht gespeichert) der
Beauftragten ebenso. Ausgeführt wird im Arbeitsordner des Beauftragten; gesperrt, solange er oder der Orchestrator
arbeitet. Vermerkt wird in beiden Chats, beide Agenten erfahren es mit ihrer nächsten Nachricht. Code:
[aenderungen-dienst.ts](../server/adt/aenderungen-dienst.ts), [chat-auftraege.ts](../server/beauftragung/chat-auftraege.ts).

Code: [ChatSpalte.tsx](../oberflaeche/komponenten/chat/ChatSpalte.tsx), [UnterSpalte.tsx](../oberflaeche/komponenten/chat/UnterSpalte.tsx),
[GrossAnsicht.tsx](../oberflaeche/komponenten/chat/GrossAnsicht.tsx),
[datei-staende.ts](../server/dateien/datei-staende.ts).

## In der Simulation ausprobieren

- „Erstelle einen **Bericht** als Datei“ – Plan, zwei Dateien, Downloads.
- „Erstelle ein Konzept als **Word** und eine **Excel**-Liste“ – `.docx` und `.xlsx` zum Download.
- „Bitte **verlink**e die Doku im Ticket“ – Freigabe-Karte; nach „Ablehnen“ antwortet der Agent, was fehlt.

## Abnahme am Firmenrechner

1. Ein Tool mit Regel „Freigabe“ aufrufen lassen: Karte ist eine Zeile, Details zugeklappt, aufklappbar.
2. **Ablehnen**: Der Agent macht weiter und sagt am Ende, was nicht ging. Kein „abgebrochen“.
3. **Stopp** während einer offenen Freigabe hält den Agenten an.
4. „Schreib mir eine Zusammenfassung als Markdown-Datei zum Download“: Download-Karte unter der Antwort, Datei lädt.
5. Agent ändert eine vorhandene Datei im Arbeitsordner (z. B. angehängte Textdatei nach `notizen.md` kopieren
   und ändern lassen): erscheint rechts unter „Dateien“ mit +/−; Großansicht zeigt Vorher, Vergleich, Nachher.
   **Wichtig zu prüfen:** ob Copilot bei jedem Schreiben `kind: "write"` fragt bzw. ob der Hook `path` liefert –
   sonst fehlt die Datei in der Liste.
6. Aufgabe mit mehreren Schritten: Plan erscheint rechts und wird abgehakt.
7. Kontext-Balken bewegt sich nach jeder Nachricht.
8. ABAP-Änderung im Übungssystem: Objekt rechts unter „ABAP-Objekte“, Großansicht mit Teilen.
9. Projekt-Chat: Projektdateien rechts, Klick zeigt den Inhalt.
10. „Erstelle ein Konzept als Word mit einer Tabelle der Objekte“: `.docx` öffnet in Word **ohne Reparatur-Meldung**,
    Überschriften als Formatvorlagen (Navigationsbereich), Tabelle mit Kopfzeile, ABAP-Namen mit Unterstrichen intakt.
11. „Erstelle eine Excel-Liste mit Kundennummern und Beträgen“: `.xlsx` öffnet in Excel ohne Reparatur-Meldung,
    Kopfzeile fixiert mit Filter, Beträge rechnen (Summe markieren), Kundennummern mit führenden Nullen.
12. Klappt der Aufruf von `excel_erstellen` mit dem gewählten Modell (verschachteltes `zeilen`-Feld)? Falls ein Modell
    das Schema ablehnt, Foto der Fehlermeldung.
13. Agenten-Seite, Leiste rechts: MCP-Server und „Eingebaute Werkzeuge“ aufklappen; Haken bei `plan_setzen` weg →
    verschwindet in der Mitte, im nächsten Chat kein Plan rechts. In der Mitte `word_erstellen` auf **Freigabe**:
    Freigabe-Karte vor dem Erzeugen. Bestehender Agent, bei dem Projekt-Werkzeuge abgewählt waren: dort ohne Haken.
14. Skills, Instructions und „Darf beauftragen“ (mit Höchstzahl) nur noch in der Leiste; Knopf oben rechts öffnet sie.
15. Instructions & Skills: beim Skill stehen die Dateien als Balken rechts neben dem Editor.
16. Neuer Chat: Spalte rechts ist zu. Aufgabe mit Plan oder Download → Spalte geht von selbst auf. Zuklappen, weiterarbeiten
    lassen, bis Neues kommt → geht wieder auf. Chat ohne solche Inhalte öffnen → bleibt zu (E-170).
17. „Erstelle eine Präsentation mit 5 Folien zum Konzept, eine davon mit einer Tabelle der Objekte“: `.pptx` öffnet in
    PowerPoint **ohne Reparatur-Meldung**, Titelfolie, Aufzählungszeichen eingerückt unter dem Titel, nummerierte
    Unterpunkte beginnen bei „a.“, Tabelle mit farbiger Kopfzeile, Text bleibt auf der Folie (E-169).
18. Navigation: keine Seite „Einrichtung“ mehr (E-171).
19. Orchestrator beauftragt einen Entwickler, der im Übungssystem ein Programm ändert: In der Spalte des Orchestrators
    unter „Agenten“ den Entwickler aufklappen → darunter seine ABAP-Objekte, Plan, Kontext; Klick auf das Objekt zeigt
    die Großansicht. Chat-Symbol rechts in der Zeile öffnet den Unter-Chat (E-172).
20. Derselbe Lauf: Unter der Antwort des Orchestrators steht das Objekt mit **Keep/Undo**; Keep aktiviert. Danach im
    Unter-Chat: Objekt steht dort als „behalten“. Ebenso Undo (in einem zweiten Versuch). Während der Orchestrator
    noch arbeitet, sind die Knöpfe gesperrt (E-173).
21. Entwickler ändert, speichert aber nicht (Entwurf): im Orchestrator-Chat „nicht gespeichert“ mit Keep/Undo;
    Aufklappen zeigt den Vergleich.

## Vorschläge (offen)

| Nr. | Vorschlag | Grund |
|---|---|---|
| V-115 | **Ablehnen ohne Rückfrage** (kein `confirm`), weil nichts mehr abbricht | Weniger Klicks; Stopp bleibt für echtes Anhalten |
| V-116 | **„Ändern“ als dritter Knopf** an der Freigabe-Karte, Feld erst auf Klick | Karte bleibt eine Zeile; Eingabefeld geht weiterhin |
| V-117 | ~~nicht abschaltbar~~ (durch E-162 ersetzt) – im Prozess weiterhin nicht als Tool-Zeile (Plan rechts, Datei als Karte) | Doppelte Anzeige vermeiden |
| V-118 | **Vorher = Stand vor der ersten Änderung im Chat**, nachher = jetzt auf der Platte | Zeigt, was der Chat insgesamt geändert hat; spätere Änderungen auch von Hand sichtbar |
| V-119 | **Keep/Undo bleiben unter der Antwort**, die Großansicht zeigt ABAP-Objekte nur an | Eine Stelle für Aktionen am SAP-System |
| V-120 | **Kontext-Füllstand nur im Speicher** (nach Neustart erst wieder nach der nächsten Nachricht) | Kein Speichern bei jedem Modellaufruf |
| V-122 | ~~ohne Regel~~ (durch E-162 ersetzt) – im Prozess als Tool-Zeile sichtbar | Sichtbar nach E-114 |
| V-123 | **Kein Layout darüber hinaus**: keine Bilder, Kopf-/Fußzeilen, Formeln, Diagramme, Vorlagen | Reicht für Konzepte und Listen; Firmenvorlage (.dotx) später, wenn gewünscht |
| V-124 | **Zahl oder Text in Excel**: Zahl, wenn der Agent eine Zahl schickt oder Text wie eine Zahl ohne führende Null aussieht | Kundennummern bleiben „0000100042“, Beträge lassen sich summieren |

| V-125 | **Eingebaute Werkzeuge auch bei geplanten Aufgaben wegnehmbar** (Liste „Tools wegnehmen“) – das Gateway kann es schon, nur die Auswahl fehlt | Gleiche Möglichkeiten wie bei MCP-Tools |
| V-126 | **Alle vier Regeln für alle eingebauten Werkzeuge**, auch wo „Freigabe“ wenig Sinn ergibt (`rueckfrage_stellen`) | Eine Bedienung wie bei MCP-Servern, keine Sonderfälle |

| V-127 | **Je beauftragtem Agenten eine Zeile** in der Spalte, mit dem Stand seines letzten Auftrags (statt je Auftrag) | Aufgeklappt zeigt sie seinen Unter-Chat – mehrere Zeilen für denselben Chat wären doppelt |
| V-128 | **Keep/Undo an beiden Stellen** (Orchestrator- und Unter-Chat), der Stand gleicht sich über den Änderungssatz ab | Wer im Unter-Chat nachschaut, kann dort weiter entscheiden |
| V-129 | **Projektgedächtnis nicht noch einmal unter dem beauftragten Agenten** | Steht schon in der Spalte des Chats |

V-121 (Word/Excel nicht gebaut) ist durch E-161 erledigt.
