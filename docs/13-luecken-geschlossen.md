# 13 – Lücken geschlossen (2026-12-07)

Status: **gebaut 2026-12-07, am selben Abend nachgebessert (E-102 bis E-106), auf dem Privatrechner
gegen Simulation und Stellvertreter getestet (124 Tests). Abnahme am Firmenrechner steht aus –
Checkliste unten.**
Grundlage: E-94 bis E-106, Vorschläge V-38 bis V-44 ([06-entscheidungen](06-entscheidungen.md)).

## Was sich geändert hat

| Lücke (vorher) | Jetzt | Code |
|---|---|---|
| Postfach zeigt Argumente als JSON | Eine Zeile, was passiert („ABAP-124 → In Arbeit“, „„Doku“ im Bereich ABAP“, „Kommentar an ABAP-7“), darunter kurze Felder als Tabelle, lange Texte als Markdown bzw. gereinigtes HTML (Confluence), Quelltext unverändert. **Als JSON** zeigt genau, was ausgeführt wird. Gilt im Postfach, in der Vorschlagskarte, **in den Tool-Karten im Chat und im Ablauf-Baum** (V-39, E-102) | `gemeinsam/argumente-darstellung.ts`, `oberflaeche/komponenten/ArgumenteAnzeige.tsx` |
| Postfach ohne Filter und Suche | Auswahl **Offen / Erledigt / Alle**, **Art** (Freigaben, Rückfragen, Meldungen) und **Suche** über Nummer, Tool, Workflow, Argumente, Ergebnis und Antwort | `oberflaeche/seiten/PostfachSeite.tsx` |
| Keine Übergabenotiz (V-10, Weg 2) | Lässt sich die gespeicherte Sitzung nicht fortsetzen, startet eine neue; der Agent bekommt den bisherigen Verlauf als Notiz vor der nächsten Nachricht, im Chat steht ein Hinweis (V-40) | `server/chat/uebergabenotiz.ts` |
| Instructions/Skills nicht löschbar/umbenennbar | Knöpfe **Umbenennen** und **Löschen**; Skills samt Ordner und `name:` im Kopf der SKILL.md. Die Zuordnung bei den Agenten zieht mit | `server/instructions/instructions-ordner.ts` |
| Verbrauch erst am Ende eines Laufs | Nach jedem Modellaufruf: „bisher: …“ unter der laufenden Antwort, „Chat bisher“ oben, Seite **Verbrauch** und die Credits in Lauf-Ansicht und Ablauf-Baum | `server/chat/chat-dienst.ts` (`verbrauch_bisher`) |
| Parallele Chats teilen den Workspace | **Arbeitsordner je Aufgabe** `<workspace>/aufgaben/<id>` – Chats, beauftragte Agenten, jede Aufgabe eines Workflows. MCP-Server bekommen ihn über den Platzhalter `{workspace}` (V-38). Löschen eines Chats nimmt den Ordner mit; Liegengebliebenes räumt **Einrichtung → Arbeitsordner** auf (E-104) | `server/arbeitsordner/` |
| MCP-Server nur als Prozess | Art **HTTP** (Streamable HTTP) oder **SSE** mit Adresse und Kopfzeilen – in der App (eigener Client) und für Copilot (V-44) | `server/mcp/transport/` |
| Alte Freigabewege ohne Warten (E-44/E-45) | Ausgebaut: `auf_freigabe_warten` und „Vorschlag ablegen, weiterarbeiten“ gibt es nicht mehr. Jeder Aufruf wartet auf David | `server/gateway/gateway.ts`, `server/postfach/` |
| Zertifikat bei jeder SAP-Anmeldung anklicken | **Anmeldung im Hintergrund** (Standard): eigenes Edge-Profil mit automatischer Zertifikatswahl, Edge unsichtbar; nach 30 s ohne Erfolg geht Edge sichtbar auf wie bisher (E-96, V-43) | `server/adt/edge-profil.ts`, `sso-anmeldung.ts` |
| Workflows: Dateien nur als Text | **Dateien fast aller Art**, im Chat und in Workflows – **außer PDF** (E-100, E-103, V-41, V-42) – siehe unten | `server/dateien/` |
| Orchestrator gleichzeitig? | Mehrere `agent_beauftragen` in einer Antwort laufen parallel; der Orchestrator wird im Auftrag darauf hingewiesen. Mit Tests abgesichert (E-98) | `server/beauftragung/beauftragung.ts` |

Ausdrücklich **nicht** gebaut (E-95, E-97, E-99, E-101): Transporte und Pakete außer `$TMP`,
Rückgängig für Änderungen, die nur im Workspace liegen, Fortsetzen unterbrochener Aufträge im Chat,
Benachrichtigungen ohne offenes Browserfenster, parallele Zweige im Workflow.

## Nachgebessert am Abend (E-102 bis E-106)

| Was | Wie | Code |
|---|---|---|
| Tool-Karten im Chat zeigten JSON | Kopfzeile: Tool und worum es geht („ABAP-124“, „ABAP-124 → In Arbeit“); aufgeklappt die Argumente wie im Postfach („Als JSON“ per Knopf), JSON-Ergebnisse eingerückt. Ebenso im Ablauf-Baum (E-102) | `oberflaeche/komponenten/ToolAufruf.tsx`, `ArgumenteAnzeige.tsx`, `ablauf/ToolReihe.tsx` |
| PDFs wurden über `unpdf` als Text ausgelesen | **PDF ist raus** (E-103): Chat und Workflow-Start nehmen keine PDF an („bitte als .txt, .md oder .docx“); kommt doch eine an, bekommt der Agent nur einen Hinweis. Paket `unpdf` entfernt | `server/dateien/auslesen.ts`, `oberflaeche/dateien-lesen.ts` |
| Arbeitsordner gelöschter Chats blieben liegen | Löschen eines Chats löscht seinen Ordner (und die seiner Aufträge). Ältere Reste: **Einrichtung → Arbeitsordner → Aufräumen** (nur Ordner mit Aufgaben-ID ohne Aufgabe, nach Rückfrage). Lässt Windows einen Ordner nicht los (Datei offen), bleibt er liegen und taucht dort wieder auf (E-104) | `server/arbeitsordner/arbeitsordner.ts`, `server/http/routen-arbeitsordner.ts`, `oberflaeche/seiten/EinrichtungSeite.tsx` |
| Kein Weg, eine Antwort weiterzugeben | **Kopier-Icon** (⧉) oben rechts an jeder Antwort des Agenten (erscheint beim Darüberfahren) und an jedem Abschnitt eines Workflow-Ergebnisses. Kopiert wird der Markdown-Text; Tabellen mit Tabulatoren, damit sie sich in Excel einfügen lassen (E-105) | `oberflaeche/komponenten/KopierKnopf.tsx` |

Bewusst so gelassen (E-106): Eine Tool-Regel von *verbieten* auf *erlauben* wirkt erst in der nächsten
Sitzung; im Builder nur „Verwerfen“; keine Texterkennung, keine alten Formate (.doc/.xls/.ppt/.msg).

## Dateien als Eingabe

Im Chat: Knopf **Datei …**, Dateien auf das Eingabefeld ziehen oder einfügen (Screenshot aus der
Zwischenablage). Im Workflow: Input-Feld der Art „Datei“.

| Art | Was der Agent bekommt |
|---|---|
| Text, Quelltext, CSV, JSON, XML, Markdown | den Text (UTF-8, UTF-16 oder Windows-1252 wie bei SAP-GUI-Exporten) |
| PDF | **nicht unterstützt** (E-103) – die Oberfläche lehnt sie beim Anhängen ab |
| Word, Excel, PowerPoint (docx, xlsx, pptx) und OpenDocument (odt, ods, odp) | den Text; Tabellen als Zeilen mit Tabulatoren, je Blatt bzw. Folie eine Überschrift |
| PNG, JPEG, GIF, WebP | das Bild selbst (als Anhang an das Modell) |
| andere Bilder, alte Office-Formate (.doc/.xls/.ppt), Outlook (.msg), Archive, Binärdateien | Name, Art, Größe und ein Hinweis (z. B. „bitte als .docx speichern“) |

Abgelegt wird im Arbeitsordner der Aufgabe unter `eingaben/`, der ausgelesene Text daneben als
`<name>.txt`. Bis 30 000 Zeichen (alle Dateien einer Nachricht zusammen) steht der Text direkt in der
Nachricht, als Daten markiert; längere Texte liest der Agent bei Bedarf selbst aus dem Ordner. Grenzen:
25 MB je Datei, 60 MB und 10 Dateien je Nachricht. Im Verlauf stehen die Dateien als Marken an der
Nachricht (Klick lädt sie herunter), mit Art, Größe und was der Agent davon lesen kann.

Workflows: Die Datei wird beim Start abgelegt (`<workspace>/workflow-eingaben/<zeit>/`); ihr Text (bis
200 000 Zeichen) geht wie bisher als Daten an jeden folgenden Agenten, Bilder als Bild – auch an die
Agenten, die ein Orchestrator beauftragt.

## Annahmen, die erst am Firmenrechner geprüft werden können

- **Copilot nimmt Bild-Anhänge** (`attachments: [{ type: "file", path }]`) und das gewählte Modell kann
  Bilder sehen. Kann es das nicht, steht im Text trotzdem, wo das Bild liegt.
- **Copilot ruft mehrere `agent_beauftragen` einer Antwort gleichzeitig auf** (in der App laufen sie
  parallel; ob das Modell sie gleichzeitig stellt, hängt vom Modell ab).
- **Edge übernimmt die Zertifikatswahl aus der Profildatei** (`profile.content_settings.exceptions.
  auto_select_certificate`) und meldet sich unsichtbar an. Getestet ist hier nur der Ablauf mit Chrome
  gegen einen lokalen Testserver ohne Zertifikat. Falls Edge die Einstellung ignoriert: Fenster geht
  nach 30 s auf wie bisher. Dann wäre die Gruppenrichtlinie `AutoSelectCertificateForUrls` (IT) der Weg.
- **Copilot verbindet HTTP/SSE-Server** mit den eingetragenen Kopfzeilen (`type: "http" | "sse"`).
- **Arbeitsordner je Aufgabe**: Copilot akzeptiert je Sitzung ein anderes `workingDirectory`, und der
  ADT-MCP bekommt `--workspace <ordner>` (Pfade mit Leerzeichen unter Windows).
- **resumeSession schlägt fehl, wenn die Sitzung fehlt** (statt still eine leere zu liefern) – sonst
  greift die Übergabenotiz nicht.

Folge für bestehende Chats am Firmenrechner: Ausgecheckte Dateien lagen bisher im gemeinsamen
Workspace. Ab jetzt arbeitet jeder Chat in seinem Ordner – der Agent checkt bei Bedarf neu aus.
„Rückgängig“ findet auch Änderungen aus dem alten gemeinsamen Ordner.

## Pakete für Nexus

Keine neuen Pakete. (`unpdf` war kurz dabei und ist mit E-103 wieder entfernt.)

## Tests

`server/dateien/dateien.test.ts` (Auslesen aller Arten, Ablage, Nachricht an den Agenten, Chat mit
Dateien), `server/mcp/mcp-http.test.ts` (Streamable HTTP mit JSON und Ereignis-Strom, SSE, Fehler),
`gemeinsam/argumente-darstellung.test.ts`, in `server/chat/chat-dienst.test.ts` Übergabenotiz, Verbrauch
live, Arbeitsordner je Aufgabe und Löschen/Aufräumen der Arbeitsordner, in `server/adt/adt.test.ts` Edge-Profil, Platzhalter und Finden von
Änderungen, in `server/instructions/` Umbenennen und Löschen, in Workflows und Chat-Aufträgen die
parallelen Aufträge des Orchestrators und Datei-Eingaben im Workflow.

## Abnahme am Firmenrechner

Vorbereitung: ZIP entpacken, `npm install`, `npm start`.

**A. Dateien**

1. Chat, **Datei …**: eine Word-Datei, eine Excel-Datei und einen Screenshot anhängen (Screenshot mit
   Strg+V ins Eingabefeld), „Fasse die Dateien zusammen“ → die Nachricht zeigt drei Marken mit Art und
   „… Zeichen Text“ bzw. „als Bild beim Modell“; der Agent nennt Inhalte aus allen drei, auch was auf
   dem Screenshot zu sehen ist → **Foto**.
2. Eine PDF anhängen → sie erscheint nicht als Anhang, darunter steht „PDFs werden nicht unterstützt …“.
3. Workflow mit Input-Feld „Datei“, eine Excel-Datei hochladen, Agent „Fasse die Tabelle zusammen“ →
   Ergebnis passt.

**B. SAP-Anmeldung im Hintergrund**

4. MCP-Server → ADT: „Im Hintergrund anmelden“ ist angehakt. **Abmelden**, dann **Anmelden** → ohne
   Edge-Fenster „Im Hintergrund per SSO angemeldet.“ → **Foto**. Geht stattdessen nach 30 s Edge auf:
   Foto vom Text darüber („Im Hintergrund ging es nicht (…)“). Bei mehreren Zertifikaten den Aussteller
   unter „Anmeldung (erweitert)“ eintragen und erneut probieren.
5. App neu starten, im Chat mit dem ABAP-Entwickler etwas speichern lassen → kein Edge-Fenster.

**C. Plattform**

6. Postfach: Ein Workflow-Lauf mit Freigabe für „Ticket verschieben“ bzw. „Seite anlegen“ → die Karte
   zeigt oben „ABAP-… → …“ bzw. den Seitentitel, darunter die Felder; „Als JSON“ zeigt das Original →
   **Foto**. Filter „Erledigt“ und eine Suche nach der Ticketnummer ausprobieren.
7. Verbrauch: Lange Aufgabe geben → während der Agent arbeitet, wächst „bisher: …“ unter der Antwort und
   „Chat bisher“ oben; die Seite Verbrauch in einem zweiten Tab zählt mit.
8. Instructions & Skills: eine Test-Instruction (z. B. „test-hallo“ aus der Abnahme von Schritt 4) umbenennen → bei „Assistent“ weiter
   angehakt; dann löschen → Zuordnung weg.
9. Zwei Chats gleichzeitig mit dem ABAP-Entwickler, beide checken dieselbe Klasse aus → im Workspace-Ordner
   unter `aufgaben\` zwei Unterordner mit je eigener Datei.
10. Falls es einen MCP-Server über HTTP gibt: eintragen (Art HTTP oder SSE, Adresse, ggf.
    `Authorization: …`) → „n Tools“; einem Agenten zuordnen und ein Tool im Chat benutzen.
11. Orchestrator: „Lass Coding- und Review-Agent gleichzeitig je eine Klasse prüfen“ → im Ablauf-Baum
    arbeiten beide Aufträge zur selben Zeit.

**D. Nachbesserungen vom Abend**

12. Im Chat etwas mit Jira machen lassen (z. B. „Lies Ticket ABAP-…“) → die Tool-Karte zeigt zugeklappt
    den Tool-Namen und die Ticketnummer; aufgeklappt die Argumente als Tabelle, „Als JSON“ zeigt das
    Original → **Foto**.
13. Über eine Antwort des Agenten fahren → oben rechts ⧉; Klick, dann in Notepad einfügen → der Text
    (mit Markdown) ist da. Ebenso am Ergebnis eines Workflow-Laufs; eine Tabelle in Excel einfügen →
    Spalten stimmen.
14. Einen Chat mit angehängter Datei löschen → unter `aufgaben\` ist sein Ordner weg.
15. Einrichtung → Arbeitsordner: zeigt die Reste früher gelöschter Chats mit Größe → **Aufräumen** →
    „Nichts aufzuräumen.“ (Bleibt etwas übrig: Foto der Meldung.)

**Bitte zurückmelden** (je Nummer ok / nicht ok): 1–15. Fotos: 1, 4, 6, 12, bei Fehlern Terminal und Browser.
