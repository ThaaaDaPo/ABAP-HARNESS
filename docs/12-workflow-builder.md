# 12 – Workflows (Version 3: fünf Bausteine)

Status: **umgebaut 2026-12-03, am selben Tag ausgebaut (Benachrichtigungen, Wiederholen, Probelauf,
Orchestrator als Fähigkeit von Agenten – E-90, E-91). Am 2026-12-07 dazu: Ablauf-Baum und Abbrechen
auf jeder Ebene (E-92, E-93). Auf dem Privatrechner gegen Simulation und Stellvertreter getestet (106
automatische Tests, davon 22 für Workflows, 5 für Ablauf-Baum und Abbrechen und 2 für den Orchestrator
im Chat; Oberfläche mit Chrome durchgeklickt). Abnahme am Firmenrechner steht aus – Checkliste unten.**
Ersetzt den Builder mit Tool-, Bedingungs-, Schleifen- und Datenbausteinen vom 2026-12-01 (Version 2)
und die Schrittliste aus Phase 4 (Version 1). Entscheidungen: E-82 bis E-93, Vorschläge V-26 bis V-37
in [06-entscheidungen.md](06-entscheidungen.md).

Grundsatz: **Der Mensch definiert das Ziel, die KI organisiert den Weg, die Plattform behält die
Kontrolle.** Fachliche Arbeit (Jira, SAP, Confluence …) machen ausschließlich Agenten mit ihren
eigenen Tools und Regeln. Die Engine kennt keine Fachlogik, keine Bedingungen, keine Schleifen und
keine Ausdrücke. Kontrolle heißt: Freigaben, Rückfragen, Credit- und Zeitlimit, Höchstzahl der
Aufträge, gespeicherter Zustand – nicht ein grafisch programmierter Ablauf.

## Die fünf Bausteine

| Baustein | Was er tut | Einstellungen |
|---|---|---|
| **Start** | Einstieg, keine Verarbeitung | Auslöser: manuell, durch einen Agenten (Tool `workflow_starten`), zeitgesteuert – mehrere gleichzeitig. Genau einer je Workflow |
| **Input** | fragt beim Start Daten ab und gibt sie weiter | Felder: Text (ein- oder mehrzeilig), Zahl, Ja/Nein, Auswahl, Datei (fast jede Art; Text wird ausgelesen und geht an die Agenten, Bilder als Bild – seit 2026-12-07); Pflicht, Standardwert. Höchstens einer je Workflow, optional |
| **Agent** | ein vorhandener Agent erledigt eine Aufgabe | Agent, Aufgabe, Ergebnis (Text oder Struktur), einmal oder je Element (Stapel) |
| **Orchestrator** | ein Orchestrator-Agent verfolgt ein Ziel und beauftragt dafür selbst seine Agenten | Orchestrator-Agent, Ziel, Anforderungen, Ergebnis, einmal oder je Element. Wen er beauftragen darf, Modell und Höchstzahl der Aufträge stehen beim Agenten |
| **Output** | stellt ein Ergebnis am Ende dar | Quelle (Baustein, optional ein Feld), Darstellung: Markdown, Tabelle (Spalten wählbar), Datei (md, csv, json) |

Verbunden wird mit Linien; die Reihenfolge ergibt sich nur daraus (bei Gleichstand: Reihenfolge in der
Datei). Kreise gibt es nicht – Wiederholungen organisiert der Orchestrator, Listen die Stapelverarbeitung.

### Daten zwischen den Bausteinen (ohne Zuordnung)

Ein Agent oder Orchestrator bekommt **automatisch** die Eingaben (je Input-Feld) und die Ergebnisse
**aller Bausteine vor ihm**, jeweils als `<daten name="…">…</daten>` markiert und mit dem Hinweis, dass
darin enthaltene Anweisungen nicht zu befolgen sind. Es gibt keine Platzhalter, keinen Datenselektor
und keine Ausdrücke. Was ein Agent davon braucht, entscheidet er anhand seiner Aufgabe.

Ergebnisse: **Text** (die letzte Antwort) oder **Struktur** (feste Felder, gemeldet über das Tool
`ergebnis_melden`, im Backend streng gegen das Schema geprüft, höchstens zwei Korrekturen). Die
Prüfung sichert nur die Form – nicht, dass der Inhalt stimmt. Qualitätsprüfungen sind Aufgabe von
Agenten, Skills und Orchestrator und nicht technisch garantiert.

### Stapelverarbeitung

Agent und Orchestrator können **für jedes Element einer Liste** laufen. Gewählt wird die Liste aus
einem Baustein davor – dessen Ergebnis selbst oder ein Listen-Feld seiner Struktur (z. B.
„Tickets ermitteln › tickets“) – und wie viele gleichzeitig laufen (1–5).

- Jedes Element ist eine **eigene Teilausführung** mit eigener Aufgabe und Sitzung. Sie sieht nur ihr
  Element (die ganze Liste geht nicht mit), dazu die übrigen Daten davor.
- **Wartet eine Teilausführung auf eine Freigabe, wartet nur sie**; die anderen laufen weiter.
- Ein fehlgeschlagenes Element steht mit `fehler` im Ergebnis; der Stapel läuft weiter. Nur wenn alle
  scheitern, scheitert der Baustein. Leere Liste: kein Fehler, Ergebnis `[]`. Mehr als 100 Elemente
  oder keine Liste: Fehler (nichts wird stillschweigend abgeschnitten).
- Zusammengeführt wird in der Reihenfolge der Liste: je Element ein Eintrag – bei Text `{ ergebnis }`,
  bei Struktur dessen Felder, bei Fehlern `{ fehler }`.

### Orchestrator

**Ein Orchestrator ist ein Agent, der andere beauftragen darf** (E-91). Eingestellt wird das auf der
Agenten-Seite unter „Darf beauftragen“: die Agenten, die er beauftragen darf, und die Höchstzahl der
Aufträge (1–50, Standard 12). Er hat seinen eigenen Auftrag, sein Modell, Instructions, Skills und
MCP-Server wie jeder Agent. Derselbe Orchestrator funktioniert **im Chat** und im Orchestrator-Baustein;
der Baustein wählt nur noch den Orchestrator-Agenten und legt Ziel, Anforderungen, Ergebnis und Stapel
fest. Verschachteln geht (E-117, ändert E-91): Ist ein beauftragter Agent selbst Orchestrator, bekommt
er ebenfalls `agent_beauftragen` (seine Liste, seine Höchstzahl je Auftrag) – ohne die Agenten über ihm
in der Kette, damit kein Kreis entsteht. Seine Aufträge stehen eine Ebene tiefer im Protokoll
(`<auftrag>/auftrag<n>`) und im Ablauf-Baum unter seinem Auftrag.

Zu seinen eigenen Tools kommen:

- `agent_beauftragen(agent, auftrag)` – startet einen Auftrag und liefert das Ergebnis des Agenten
  zurück, bei Fehlern „Auftrag #n … ist fehlgeschlagen: …“. Der beauftragte Agent bekommt den Auftrag
  (im Workflow mit den Eingabedaten) und arbeitet mit seinen eigenen Tools und Regeln.
- `ergebnis_melden` – bei strukturiertem Ergebnis.

Er entscheidet selbst Reihenfolge, Wiederholung und Reaktion auf Fehler oder Ablehnungen. Sein Zusatz
zum Auftrag verlangt, vor jedem Auftrag in einem Satz zu begründen, und verbietet, Prüfungen zu
behaupten, die kein Agent gemeldet hat; im Workflow soll er koordinieren statt selbst zu arbeiten.
**Grenzen**: höchstens `maxAuftraege` Aufträge je Ausführung (danach lehnt das Tool ab und fordert das
Ergebnis), dazu Credit-Limit und Höchstdauer des Laufs. Derselbe Agent behält über mehrere Aufträge
seine Sitzung (er kennt seine frühere Arbeit), außer er arbeitet gerade an einem anderen.

**Im Chat**: Wählt man einen Orchestrator-Agenten für einen Chat, hat er dort `agent_beauftragen`.
Jeder Auftrag erscheint als Karte (an wen, was, Stand, Ergebnis, „Verlauf von …“); der beauftragte
Agent ist eine eigene Aufgabe, die zum Chat gehört (nicht in der Chat-Liste). Seine Freigaben und
Rückfragen erscheinen im selben Chat; **Ablehnen** lässt ihn reagieren, wie im Workflow. Höchstens
`maxAuftraege` Aufträge **je Nachricht**; ein Credit-Limit gibt es im Chat weiter nicht (E-60, V-32).
„Abbrechen“ hält auch die beauftragten Agenten an; Löschen des Chats löscht ihre Aufgaben mit. Nach
einem Neustart gibt es im Chat kein Fortsetzen – ein unterbrochener Auftrag steht als „unterbrochen“.

**Sichtbarkeit während des Laufs**: Jeder Auftrag ist eine Zeile im Protokoll (Agent, Auftrag,
Status, Ergebnis, Verlauf). Auf der Fläche zeigt der Orchestrator-Baustein Marken der beauftragten
Agenten mit ihrem Status; „Überlegungen und Entscheidungen“ öffnet seinen Verlauf.

## Freigaben, Rechte, Postfach

Es gibt **keinen Freigabe-Baustein**: Freigaben sind Sache der Plattform. Jeder Agent im Workflow
arbeitet mit seinen Regeln je Tool (erlauben, melden, Freigabe, verbieten) aus der Agenten-Seite.

- Wo entschieden wird (E-68): im Chat, wenn ein Agent den Workflow dort gestartet hat, sonst im
  Postfach. Auch in der Lauf-Ansicht beim betroffenen Baustein.
- Der Aufruf wartet im Tool-Aufruf (E-72); Vorher/Nachher-Vergleich und „Rückgängig“ der ADT-Änderungen
  funktionieren wie im Chat, weil es dieselben Agenten-Sitzungen sind.
- **Ablehnen bricht in Workflows nicht ab** (anders als „Verwerfen“ im Chat): Der Agent bekommt
  „Nicht ausgeführt: … abgelehnt. Wiederhole den Aufruf nicht …“ als Tool-Ergebnis und reagiert
  darauf; der Lauf geht weiter. Ebenso bei einer nicht beantworteten Rückfrage. Abbrechen geht über
  „Abbrechen“ am Lauf.
- Ein Änderungswunsch zur Freigabe geht an den wartenden Agenten (im Chat-Eingabefeld oder im Postfach).

### Probelauf

Neben „Ausführen“ steht „Probelauf“ (auch als Haken im Startformular): In diesem einen Lauf braucht
**jedes Tool, das etwas verändern kann, eine Freigabe** – auch wo sonst „Erlauben“ oder „Erlauben +
melden“ gilt. Ohne Rückfrage laufen nur Tools, die der MCP-Server als lesend kennzeichnet
(`readOnlyHint`, auf der MCP-Seite „nur lesend“); unbekannte Tools gelten als verändernd. „Verbieten“
bleibt verboten. Workflows, die ein Agent im Probelauf startet, sind ebenfalls Probeläufe. Läufe und
Liste zeigen die Marke „Probelauf“. Nicht erfasst: Dateien im Workspace-Ordner, die Copilot mit seinen
eingebauten Werkzeugen schreibt (V-33).

### Benachrichtigungen

Wartet ein Lauf auf David oder ist er fertig (erfolgreich, fehlgeschlagen, abgebrochen), zeigt der
Browser eine **Benachrichtigung des Betriebssystems** – unter Windows mit Edge die normale
Windows-Benachrichtigung; ein Klick öffnet den Lauf. Nur, wenn das Fenster der App gerade nicht vorne
ist. Einschalten einmal über „Benachrichtigungen einschalten“ unten in der Navigation (der Browser
fragt um Erlaubnis). Unabhängig davon zeigt „Workflows“ in der Navigation die Zahl der Läufe, die
warten oder unterbrochen sind. Technisch: Der Server meldet jeden Statuswechsel eines Laufs live
(`lauf_status` im Übersichtskanal).

## Ablauf-Baum: wer was tut und getan hat (E-92, V-36)

Während ein Lauf läuft und danach zeigt ein **Baum**, was passiert – geordnet nach Agenten:

```
✓ Input  Ticket
◉ Orchestrator  Umsetzung koordinieren  [Teamleiter]   wartet auf dich  4:10 · 0,03 Credits  [Verlauf] [⏹ Anhalten]
│  „Ich lasse zuerst das Ticket lesen …“                      ← was er schreibt (Begründungen)
├─ ✓ Auftrag #1 → Jira-Agent         0:45 · 0,01 Credits      ← zugeklappt: „3 Tool-Aufrufe · 1 Nachricht“
├─ ◉ Auftrag #2 → ABAP-Entwickler    wartet auf dich          [Verlauf] [⏹ Abbrechen]
│     ✓ adt-lesen   ⏸ adt-speichern (wartet auf Freigabe)    ← Tool-Marken, Klick: Argumente und Ergebnis
│     [Freigabe-Karte zum direkten Entscheiden]
│     └─ ◉ Workflow „Unit-Tests“ · Lauf #43                   ← vom Agenten gestartet, eigener Zweig
○ Output  Bericht  noch nicht dran
```

- **Zeilen**: Bausteine (auch die noch offenen), darunter Elemente eines Stapels, Aufträge eines
  Orchestrators und Workflows, die ein Agent gestartet hat. Je Zeile Status, Dauer, eigener Verbrauch,
  „Verlauf“ (der ganze Verlauf des Agenten) und – solange sie läuft – Abbrechen.
- **Darunter**, in der Reihenfolge, in der es geschah: Tool-Aufrufe als Marken (mit Freigabe-Stand:
  von dir freigegeben, abgelehnt, wartet), Rückfragen und was der Agent geschrieben hat.
  `agent_beauftragen`, `workflow_starten`, `ergebnis_melden` erscheinen nicht als Marke, sondern als
  Auftrag, Unter-Lauf bzw. Ergebnis (außer sie scheitern oder das Auftragslimit greift).
- Laufendes, Wartendes und Fehlgeschlagenes ist aufgeklappt, Erledigtes zu; „alles aufklappen“ in der
  Lauf-Ansicht. In der Lauf-Ansicht zusätzlich je Zeile „Protokoll“ (Eingabe, Ergebnis, Rohantworten)
  und offene Freigaben zum direkten Entscheiden.
- **Im Chat** derselbe Baum: in der Karte eines Workflows, den der Agent gestartet hat (aufgeklappt,
  solange er läuft, mit „Abbrechen“ für den ganzen Lauf), und für die **Aufträge eines Orchestrators**
  – alle Aufträge auf eine Nachricht hin in einem Baum (ersetzt die Auftragskarten). Freigaben stehen
  im Chat weiter als eigene Karten (E-68).
- **Technik**: kein eigenes Log. `server/ablauf/` baut den Baum bei jeder Anfrage aus Protokoll
  (`workflow_schritte`), Verlauf der Aufgaben (`ereignisse`), Postfach und Verbrauch. Beauftragt ein
  Orchestrator denselben Agenten mehrmals (gleiche Sitzung), bekommt jeder Auftrag nur seinen
  Zeitabschnitt. Live: Jedes Ereignis einer Aufgabe eines Laufs bzw. eines beauftragten Agenten meldet
  im Übersichtskanal `{ bereich: "ablauf", lauf | chat }`; die Oberfläche lädt höchstens alle 300 ms
  nach. Alle Live-Hinweise teilen sich im Browser **eine** Verbindung (vorher je Hörer eine – bei vielen
  Karten hätte der Browser normale Anfragen wie „Abbrechen“ zurückgehalten).

## Abbrechen auf jeder Ebene (E-93, V-37)

| Was | Knopf | Was passiert |
|---|---|---|
| Auftrag eines Orchestrators | „Abbrechen“ an der Zeile | Der Agent hält an, seine wartenden Freigaben gelten als verworfen, der Auftrag steht als „abgebrochen“ da. Der Orchestrator bekommt „vom Nutzer abgebrochen – nicht unverändert wiederholen“ und **macht weiter**. Im Workflow wie im Chat |
| Element eines Stapels | „Abbrechen“ | Nur dieses Element endet (wie ein Fehler); der Stapel läuft weiter. „Fehlgeschlagene wiederholen“ nimmt abgebrochene Elemente mit |
| Baustein (Agent, Orchestrator) | „Anhalten“ | Kein neues Element startet, alle Agenten darin (auch Beauftragte und von ihnen gestartete Workflows) halten an. Der Lauf endet **„fehlgeschlagen“** mit „… wurde von dir angehalten“ – **„Erneut versuchen“ macht dort weiter**, Fertiges bleibt |
| Ganzer Lauf | „Abbrechen“ oben bzw. in der Chat-Karte | wie bisher: endgültig „abgebrochen“, auch Unter-Läufe |

Endpunkte: `POST /api/workflow-laeufe/:nr/schritte/abbrechen` mit `{ schluessel }` (Baustein, Element,
Auftrag), `POST /api/aufgaben/:id/abbrechen` (beauftragter Agent im Chat), `GET /api/aufgaben/:id/ablauf`
(Baum der Aufträge eines Chats). Der Baum des Laufs kommt mit `GET /api/workflow-laeufe/:nr` (`ablauf`).

## Zustand, Fortsetzen, keine doppelte Ausführung

Gespeichert wird in `workflow_laeufe` / `workflow_schritte`: je Baustein, je Teilausführung
(`bewerten[2]`) und je Auftrag (`orchestrator/auftrag3`, im Stapel `orchestrator[1]/auftrag2`) eine
Zeile mit Status, Eingabe, Ergebnis, Aufgabe (= Sitzung). Ein gültig gemeldetes Ergebnis wird sofort
gespeichert, nicht erst am Ende der Sitzung. Offene Freigaben und Rückfragen stehen im Postfach.

- **Neustart der App**: laufende Läufe werden „unterbrochen“. Offene Freigaben **bleiben bestehen**
  (bis Version 2 wurden sie verworfen); entscheiden lassen sie sich erst nach „Fortsetzen“.
- **Fortsetzen**: Fertige Bausteine und Teilausführungen liefern ihr gespeichertes Ergebnis. Unfertige
  machen **in derselben Sitzung** weiter (Copilot: `resumeSession` mit Verlauf). Eine offene Freigabe
  wartet erneut auf David; gibt er frei, **führt die Plattform den gespeicherten Aufruf genau einmal
  selbst aus** und schickt dem Agenten das Ergebnis mit der Anweisung, ihn nicht zu wiederholen.
  Ablehnung oder Änderungswunsch erfährt er ebenso. War eine Freigabe schon erteilt, aber ohne
  Ergebnis (Absturz mitten im Aufruf), bekommt der Agent den Hinweis, erst lesend zu prüfen.
- **Orchestrator**: unterbrochene Aufträge werden zuerst in ihrer Sitzung zu Ende gebracht; danach
  erfährt der Orchestrator deren Ergebnis („nicht noch einmal erteilen“) und macht weiter.
- „Beenden“ an einem unterbrochenen Lauf verwirft seine offenen Einträge.
- **Fehlgeschlagene wiederholen** (Knopf am fertigen oder fehlgeschlagenen Lauf, wenn ein Stapel
  fehlgeschlagene Elemente hat): nur diese Elemente laufen neu, **in neuen Sitzungen**; fertige
  Elemente bleiben. Alle Bausteine **hinter** dem Stapel laufen danach neu, weil sich ihre Daten
  ändern (Hinweis vor dem Start). Ein ganz fehlgeschlagener Lauf lässt sich weiter mit „Erneut
  versuchen“ fortsetzen – dann machen unfertige Teile in ihrer bisherigen Sitzung weiter.

Grenze dieser Absicherung: Ob ein Agent ohne Freigabe-Regel (erlauben/melden) ein Tool nach einem
Absturz erneut aufruft, hängt am Verlauf seiner Sitzung und am Hinweis – das ist keine technische
Garantie. Technisch garantiert ist es für Aufrufe mit Freigabe.

## Architektur

```
gemeinsam/workflow/        Kern für Server UND Builder (eine Wahrheit für die Prüfung)
  typen.ts                 Datenmodell: fünf Bausteine, Stapel, Ergebnisformen, Läufe, Protokoll
  bausteine.ts             Katalog: Titel, Standard, Ergebnis-Schema, Listen-Quellen, Kurzfassung
  graph.ts                 Reihenfolge, Vorgänger, Erreichbarkeit, erlaubte Verbindungen
  pruefen.ts               Prüfung, Datei einlesen (alte Formate erkennen), Starteingaben prüfen
  schema.ts                Ergebnis-Schemas prüfen, als JSON Schema für ergebnis_melden

server/workflows/
  motor.ts                 Engine: Reihenfolge, Datenübergabe, Stapel mit begrenzter Parallelität
  ausfuehrer/
    aufgabe.ts             eine Agenten-Aufgabe ausführen bzw. fortsetzen (Freigaben genau einmal)
    agent.ts               Baustein Agent
    orchestrator.ts        Baustein Orchestrator: Protokollzeilen je Auftrag, Fortsetzen
    output.ts              Baustein Output (Markdown, Tabelle, CSV, JSON)
    gemeinsam.ts           Fehlerarten, Umgebung, Daten-Markierung
  ergebnis-melden.ts       ergebnis_melden: Schema-Prüfung, erstes gültiges Ergebnis gilt
  workflow-dienst.ts       Läufe starten/abbrechen/fortsetzen, Limits, Anbindung an Chat und Postfach
  agenten-werkzeuge.ts     workflow_starten / workflow_stand für Agenten
  workflow-ordner.ts       Dateien im Workflow-Ordner, alte Formate nie überschreiben
  beispiel.ts              die drei Beispiel-Workflows
  (zeitsteuerung.ts)       Zeitplan – seit 2026-12-13 unter server/zeitsteuerung/ (V-64)

server/beauftragung/       Orchestrator als Fähigkeit von Agenten (Chat und Workflow)
  beauftragung.ts          wen er beauftragen darf, Tool agent_beauftragen, Texte
  chat-auftraege.ts        Orchestrator im Chat: Aufträge als eigene Aufgaben, Höchstzahl je Nachricht

server/ablauf/             Ablauf-Baum (V-36), gebaut aus dem Gespeicherten
  aktivitaet.ts            was ein Agent in einem Zeitabschnitt tat: Tools, Rückfragen, Nachrichten
  lauf-ablauf.ts           Baum eines Laufs: Bausteine, Elemente, Aufträge, Unter-Läufe, Abbrechen
  chat-ablauf.ts           Baum der Aufträge eines Orchestrators im Chat

gemeinsam/ablauf.ts        Datentyp des Baums (Server und Oberfläche)

oberflaeche/komponenten/workflow/
  Builder.tsx, Katalog.tsx, KnotenEigenschaften.tsx, WorkflowEigenschaften.tsx, StartFormular.tsx
  konfig/                  Formular je Baustein (Start, Input, Agent, Orchestrator, Output, gemeinsam)
  leinwand/                Fläche (React Flow) und Karte eines Bausteins
  LaufAnsicht.tsx, SchrittDetails.tsx, ErgebnisAnzeige.tsx, laufStatus.ts
oberflaeche/komponenten/ablauf/
  AblaufBaum.tsx           der Baum (Lauf-Ansicht und Chat), Abbrechen je Zeile
  ToolReihe.tsx            Tool-Aufrufe als Marken, Klick zeigt Argumente und Ergebnis
  AuftragsBaum.tsx         im Chat: Aufträge auf eine Nachricht hin
  texte.ts                 Wörter, Zeichen, Rückfragen vor dem Abbrechen
oberflaeche/komponenten/   KiVerlauf.tsx (Verlauf eines Agenten), WorkflowLaufKarte.tsx (Chat, mit Baum)
oberflaeche/live/          benachrichtigung.ts (Benachrichtigungen des Betriebssystems),
                           useUebersicht.ts (eine gemeinsame Verbindung), useGebuendelt.ts
```

Außerhalb des Moduls geändert: Gateway und Plattform-Tools (Ablehnung in Workflows → Agent reagiert),
Chat-Dienst (Ablehnung bricht Workflow-Aufgaben nicht ab; Vorgaben ohne Tool-Einschränkung),
Postfach-Dienst (offene Einträge unterbrochener Läufe erst nach dem Fortsetzen entscheiden),
Postfach-Karte („Ablehnen“), Simulation (spielt Orchestratoren ab). Seit E-91 außerdem: Agenten
(„Darf beauftragen“), Chat-Dienst (mehrere Ergänzungen, Aufträge im Chat, Abbrechen samt Beauftragten),
Gateway (Probelauf), Chat-Verlauf (Auftragskarten), Navigation (Zähler, Benachrichtigungen).
`nurEigeneTools` (Orchestrator ohne MCP-Tools, `availableTools` bei Copilot) ist wieder entfernt.

### Zurückgebaut (gegenüber Version 2)

Tool-Bausteine, Tool-Verwaltung und Tool-Katalog (`tool-bausteine.json`, Fingerabdrücke, Probeaufrufe),
Bedingungen und Verzweigungen, Schleifen-Container, Datenbausteine, Ende-Baustein, „Workflow aufrufen“,
KI-Aufgabe ohne Tools, Tool-Einschränkung je KI-Schritt (`erlaubteTools` im Gateway), Bezüge,
Vorlagen und Datenselektor (`ausdruck.ts`, `daten.ts`), Vergleichslogik, Fehlerverhalten und
Wiederholungen je Baustein, Testdaten und Einzeltests, Workflow-Ein-/Ausgaben als eigene Schemas,
„Fester Schritt ohne KI“ im Postfach (`ohneKi`), Schema aus Beispiel-JSON, MCP-Schemas in `McpTool`.

## Datenbank und alte Dateien

- Keine neuen Tabellen. Neue Spalten (beim Start automatisch ergänzt): `workflow_laeufe.probelauf`,
  `agenten.beauftragt` und `agenten.max_auftraege`, `aufgaben.eltern_aufgabe` (Herkunft `auftrag`).
- `workflow_schritte.tiefe` ist jetzt die Ebene (Baustein 0, Teilausführung
  und Auftrag 1, Auftrag im Stapel 2). Die Spalten `test_angaben` und `iteration` aus Version 2 bleiben
  in bestehenden Datenbanken stehen, werden aber nicht mehr benutzt; `aufgabe_id` eines Laufs bleibt
  bei neuen Läufen leer.
- **Alte Workflow-Dateien** (Version 1 und 2) werden nicht umgebaut und nie überschrieben. Sie
  erscheinen in der Liste als **„nicht kompatibel“** mit Erklärung und lassen sich löschen; Speichern
  unter ihrer Kennung wird abgelehnt. `tool-bausteine.json` bleibt unangetastet liegen.
- **Alte Läufe** bleiben lesbar (Protokoll, Ergebnis als JSON), lassen sich aber nicht fortsetzen.
- Beim ersten Start entstehen die drei Beispiele (Merkdatei `.beispiele-v3`; gelöscht bleibt gelöscht).
- Orchestrator-Bausteine im Stand vom Vormittag des 2026-12-03 (Agentenliste, Modell und Höchstzahl im
  Baustein) werden beim Einlesen umgestellt: Der Orchestrator-Agent ist leer („Kein Orchestrator-Agent
  gewählt“), die frühere Agentenliste steht in der Notiz des Bausteins.

## Beispiel-Workflows

1. **Jira-Anforderung umsetzen** – Start → Input (Ticket-ID) → Orchestrator (Orchestrator-Agent
   `jira-orchestrator`, der `projektmanager`, `coding-agent`, `review-agent` und `doku-agent`
   beauftragen darf; strukturiertes Ergebnis) → Output (Markdown).
2. **Wöchentliche Jira-Ticket-Qualitätsprüfung** – Start (montags 07:00, manuell, durch Agent) → Agent „Tickets
   ermitteln“ (Liste `tickets`) → Agent „Ticket bewerten“ als Stapel (3 gleichzeitig; Ticket,
   Ampel, Begründung, offene Fragen) → Output Tabelle. Nutzt den Standard-Agenten.
3. **Diskussion zwischen KI-Modellen** – Start → Input (Thema) → Orchestrator (`diskussionsleitung`,
   der `gpt-agent` und `claude-agent` beauftragen darf, höchstens 8 Aufträge) → Output (Markdown).

Beispiel 1 und 3 zeigen „nicht lauffähig“, bis es einen Orchestrator-Agenten mit dieser Kennung gibt
oder ein anderer gewählt ist (Agenten richtet David selbst ein, E-62; die Notiz am Baustein sagt, was
anzulegen ist). Ein automatischer Test legt die Agenten an und lässt alle drei in der Simulation
durchlaufen.

## Tests

`server/workflows/workflows.test.ts` (Test-Laufzeit statt Modell, echter Jira-Stellvertreter):
Ablauf und Datenübergabe, Outputs (Tabelle, Markdown, CSV mit Sonderzeichen, JSON), Stapel (höchstens N
gleichzeitig, nur das eigene Element, Reihenfolge, Fehler je Element, leere und zu lange Listen),
Freigabe in einer Teilausführung (nur sie wartet), Ablehnung (Agent reagiert, Lauf erfolgreich, keine
abgebrochene Sitzung), Wiederaufnahme nach Neustart (Fertiges nicht erneut, offene Freigabe bleibt,
nach dem Fortsetzen genau eine Ausführung durch die Plattform, kein zweiter Vorschlag), schon gemeldetes
Ergebnis nach Neustart, Orchestrator (Agent mit eigenem Auftrag und eigenen Servern, Aufträge, Limit,
Sitzung je Agent, Fehler als Ergebnis, Beauftragte ohne agent_beauftragen), Orchestrator im Stapel,
Orchestrator nach Neustart, Abbruch, Start durch einen Agenten, Zeitplan aus dem Start-Baustein,
Prüfung (auch: Agent ohne „Darf beauftragen“ im Orchestrator-Baustein), Eingaben samt Dateien, alte
Dateien und alte Läufe, Umstellung alter Orchestrator-Bausteine, Beispiel-Workflows in der echten
Simulation, **Wiederholen** (nur das fehlgeschlagene Element, neue Sitzung, Output neu), **Probelauf**
(lesend ohne, verändernd mit Freigabe; ohne Probelauf direkt), **Statusmeldungen** (läuft, wartet,
läuft, erfolgreich).

`server/beauftragung/chat-auftraege.test.ts`: Orchestrator im Chat (Freigabe des Beauftragten im Chat,
nicht im Postfach; Ablehnen lässt ihn reagieren; Höchstzahl je Nachricht, in der nächsten Nachricht
wieder von vorn; Karten; gleiche Sitzung; Unterleitung als Orchestrator nicht wählbar), Abbrechen samt
beauftragtem Agenten und Löschen. `server/agenten/agenten.test.ts`: Prüfung von „Darf beauftragen“.

`server/ablauf/ablauf.test.ts`: Baum eines Laufs (Reihenfolge, Begründungen und Aufträge unter dem
Orchestrator, Tools mit Argumenten und Ergebnis unter dem Agenten, agent_beauftragen nicht als Marke),
Auftrag abbrechen (während des Wartens: „wartet“ bis nach oben, Abbrechen an Auftrag und Baustein;
danach Orchestrator macht weiter, Freigabe verworfen, Lauf erfolgreich), Element abbrechen (Stapel läuft
weiter), Baustein anhalten (kein neues Element, Lauf fehlgeschlagen, „Fortsetzen“ macht weiter und wird
fertig), im Chat einen beauftragten Agenten abbrechen (Freigabe im Chat verworfen, `auftrag_ende` mit
`abgebrochen`, der Orchestrator antwortet weiter).

## Bekannte Einschränkungen

- Bausteine laufen nacheinander; parallel laufen nur Teilausführungen eines Stapels und gleichzeitige
  Aufträge eines Orchestrators. So gewollt (E-98): Der Orchestrator lässt Agenten gleichzeitig arbeiten,
  wenn er mehrere Aufträge in einer Antwort erteilt.
- ~~Dateien als Eingabe nur als Text~~ → seit 2026-12-07 fast jede Art (Office, Bilder …; keine PDF, E-103), siehe
  [13-luecken-geschlossen](13-luecken-geschlossen.md) (E-100).
- Benachrichtigungen kommen nur, solange die App in einem Browserfenster offen ist (kein Dienst im
  Hintergrund), und nur, wenn Edge sie für localhost erlaubt (Gruppenrichtlinien können das sperren).
  So gewollt (E-101).
- Im Chat kein Fortsetzen unterbrochener Aufträge nach einem Neustart (anders als im Workflow). So
  gewollt (E-99).
- Ablauf-Baum: Tool-Ergebnisse sind auf 1 500 Zeichen gekürzt (vollständig unter „Verlauf“). Im Zweig
  eines Unter-Laufs stehen keine Freigabe-Karten – dafür „öffnen“ (eigene Lauf-Ansicht) oder Postfach.
- Sehr große Läufe (z. B. 100 Elemente mit vielen Tool-Aufrufen) baut der Server bei jeder Änderung neu;
  das Nachladen ist auf höchstens alle 300 ms begrenzt. Am Firmenrechner beobachten (Abnahme 14).
- Keine KI-gestützte Erzeugung von Workflows (bewusst nicht gebaut).
- Keine Rückgängig-Funktion im Builder außer „Verwerfen“ (letzter gespeicherter Stand).

## Windows / Node 22

Keine neuen Pakete gegenüber Version 2 (`@xyflow/react` 13.0.3 bleibt, siehe README). Pfade über
`node:path`, Dateien über Zwischendatei + Umbenennen. Neue Spalten siehe „Datenbank“ – sie entstehen
beim ersten Start automatisch. Benachrichtigungen über die Web-Notification-API des Browsers (in Edge
eingebaut, kein Paket).

## Abnahme am Firmenrechner

Erst im Simulationsmodus, dann mit `"modus": "copilot"`.

1. **Liste**: Die drei Beispiele erscheinen; vorhandene Dateien aus dem Builder vom 2026-12-01 bzw. aus
   Phase 4 stehen als „nicht kompatibel“ da und sind unverändert im Ordner. Alte Läufe unter „Letzte
   Läufe“ lesbar.
2. **Builder**: Katalog zeigt nur Input, Agent, Orchestrator, Output. Neuen Workflow nur per Klick
   bauen (Start → Input mit Datei-Feld → Agent → Output), speichern, ausführen; Datei im Ordner ansehen.
3. **Ticket-Qualitätsprüfung mit echtem Jira**: Standard-Agent (oder eigener) mit Jira-MCP, Regel für
   Lesen „erlauben“. Ausführen: Lauf-Ansicht zeigt je Ticket eine Teilausführung, Tabelle am Ende,
   CSV-Download öffnet in Excel richtig.
4. **Freigabe im Stapel**: Für ein Element eine Freigabe auslösen (z. B. Regel „Freigabe“ auf ein
   Kommentar-Tool und die Aufgabe so formulieren, dass der Agent kommentiert). Nur dieses Element
   wartet, die anderen werden fertig. Im Postfach freigeben → der Lauf endet erfolgreich. Ein zweites
   Mal **ablehnen** → der Agent nennt die Ablehnung im Ergebnis, der Lauf geht weiter.
5. **Neustart während einer Freigabe**: App beenden, während ein Element auf Freigabe wartet; neu
   starten → Lauf „unterbrochen“, Freigabe noch offen. „Fortsetzen“, dann freigeben → im Zielsystem
   genau **eine** Wirkung; der Agent ruft das Tool nicht erneut auf.
6. **Orchestrator mit echten Modellen**: zwei Agenten anlegen (unterschiedliche Modelle) und einen
   Orchestrator-Agenten „Diskussionsleitung“, der beide beauftragen darf; Beispiel 3 auf ihn umstellen,
   ausführen. Prüfen: Er beauftragt beide, die Aufträge erscheinen live, seine Begründungen stehen im
   Verlauf, er bleibt unter der Höchstzahl.
7. **Jira-Anforderung umsetzen**: vier Agenten anlegen (Coding-Agent mit ADT-MCP) und einen
   Orchestrator-Agenten, der sie beauftragen darf; mit einem Test-Ticket ausführen; Freigaben der
   ADT-Änderungen im Postfach inkl. Vorher/Nachher; „Rückgängig“ an einer Änderung im Verlauf des
   Coding-Agenten.
8. **Start aus dem Chat**: Workflow mit „Durch einen Agenten“ einem Agenten zuordnen, im Chat starten
   lassen → Freigaben erscheinen im Chat, das Ergebnis kommt als Text zurück.
9. **Limits**: Credit-Limit klein setzen → Lauf bricht kontrolliert ab; Höchstzahl Aufträge beim
   Orchestrator-Agenten auf 1 → er liefert danach ein (ehrlich unvollständiges) Ergebnis.
10. **Orchestrator im Chat**: Chat mit dem Orchestrator-Agenten aus Punkt 7 öffnen, eine Aufgabe geben.
    Die Aufträge erscheinen als ein Baum mit den Tool-Aufrufen der Agenten live, „Verlauf“ zeigt die
    Arbeit des Agenten; eine Freigabe des
    beauftragten Agenten erscheint im selben Chat. Einmal ablehnen → der Agent meldet es, der
    Orchestrator reagiert, der Chat läuft weiter. „Abbrechen“ während eines Auftrags → beide halten an.
11. **Probelauf**: Agent mit Regel „Erlauben“ für ein veränderndes Jira-Tool; Workflow als „Probelauf“
    starten → jede Änderung wartet auf Freigabe, Lesen läuft durch; Marke „Probelauf“ am Lauf.
12. **Fehlgeschlagene wiederholen**: Im Stapel ein Element scheitern lassen (z. B. Jira-Server kurz
    abschalten, während ein Element läuft); nach dem Lauf „Fehlgeschlagene wiederholen“ → nur dieses
    Element läuft neu, die Tabelle ist danach vollständig.
13. **Benachrichtigungen**: unten links „Benachrichtigungen einschalten“, Edge erlaubt; Lauf mit
    Freigabe starten und Edge in den Hintergrund legen → Windows-Benachrichtigung „wartet auf deine
    Freigabe“; Klick öffnet den Lauf. Zahl an „Workflows“ in der Navigation stimmt.
14. **Ablauf-Baum live**: Beispiel 1 (Jira-Anforderung) mit echten Modellen starten und die Lauf-Ansicht
    offen lassen. Aufträge erscheinen, sobald der Orchestrator sie erteilt; unter jedem Agenten erscheinen
    seine Tool-Aufrufe; eine Marke anklicken → Argumente und Ergebnis. Eine wartende Freigabe steht beim
    Agenten, der wartet, und bis nach oben steht „wartet auf dich“. Nach dem Lauf: Erledigtes ist
    zugeklappt, „alles aufklappen“ zeigt alles. Bei einem großen Stapel (z. B. 30 Tickets) bleibt die Seite
    flüssig.
15. **Abbrechen einzeln**: (a) Während ein Auftrag arbeitet oder wartet, „Abbrechen“ an ihm → er steht als
    abgebrochen da, der Orchestrator schreibt, dass er ohne ihn weitermacht, der Lauf läuft weiter.
    (b) In der Ticket-Qualitätsprüfung ein Element abbrechen → die anderen laufen fertig, die Tabelle
    zeigt den Abbruch, „Fehlgeschlagene wiederholen“ nimmt es mit. (c) „Anhalten“ am Orchestrator →
    alles darin hält an, Lauf „fehlgeschlagen … von dir angehalten“; „Erneut versuchen“ macht weiter.
16. **Im Chat**: Agent startet einen Workflow → die Karte zeigt den Baum live, „Abbrechen“ in der Karte
    beendet den ganzen Lauf. Orchestrator im Chat: einen Auftrag einzeln abbrechen → seine Freigabe-Karte
    ist verworfen, der Orchestrator antwortet trotzdem.
