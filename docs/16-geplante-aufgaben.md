# 16 – Geplante Aufgaben: ein Prompt nach Zeitplan

Status: **gebaut am 2026-12-13, hier in der Simulation mit Chrome durchgeklickt. Die Abnahme am
Firmenrechner steht aus – die Checkliste steht unten.**
Grundlage: Auftrag David vom 2026-12-13, Entscheidungen E-132 bis E-138, Vorschläge V-64 bis V-75.
**Am Abend umgebaut (E-153 bis E-155, V-110 bis V-114)**: Seite ohne Seitenleiste mit Zähler neuer Ausgaben,
Freigabe im Chat des Laufs oder im Postfach, Tools je Aufgabe wegnehmen.
**Aufgeräumt am 2026-12-14 (E-165)**: nur Oberfläche – ohne Erklärtexte, Läufe wie Karten im Postfach.

## Wozu

Workflows sind noch sehr experimentell. Viele kleine Abläufe brauchen keinen Builder, nur einen Prompt,
der zu einer festen Zeit läuft, so wie bei den geplanten Aufgaben in ChatGPT und Claude. Beispiele: „Fasse jeden
Morgen die offenen Transporte zusammen“ oder „Schreib am Freitag den Wochenbericht“.

Eine **geplante Aufgabe** besteht aus Name, Prompt, Agent, Modell, Projekt (optional) und Zeitplan. Jeder
Lauf ist ein **eigener Chat** mit diesem Agenten, und der Prompt ist seine erste Nachricht.

Wie Workflows laufen geplante Aufgaben **nur, solange die App läuft**, und was verpasst wurde, wird **nicht
nachgeholt** (E-132, wie E-70).

## Bedienung

- **Navigation → Geplante Aufgaben** (nach Workflows). Keine Seitenleiste (E-153): **mittig alle Aufgaben** untereinander,
  oben rechts **Neue Aufgabe**. Je Zeile ein Symbol (lila Uhr, bei pausierten eine Pause), Name, Zeitplan und Agent, rechts
  der nächste Lauf bzw. „pausiert“. Davor, was Aufmerksamkeit braucht: ein Kreisel (ein Lauf arbeitet), „wartet auf dich“
  (Freigabe oder Rückfrage offen), ein Fehlerpunkt (letzter Lauf fehlgeschlagen), „!“ (Hinweis, z. B. „ausgelassen“); ganz
  rechts der **rote Punkt mit Zähler**: so viele beendete Läufe hast du noch nicht angesehen (V-110). Dieselbe Zahl steht
  rot in der Navigation (V-112). Erklärungen stehen nur im Tooltip (E-165).
- Ein Klick auf eine Aufgabe zeigt sie mit **allen ihren Läufen**; der Pfeil links oben führt zurück. Sobald die
  Läufe da sind, gelten die beendeten als angesehen; auf der offenen Seite bleiben sie mit einem **Punkt** markiert (V-111).
- **Neue Aufgabe / Bearbeiten** (Stift): Name, Prompt, Agent (ohne Sprachassistent), Projekt (optional), **Tools**
  (aufklappbar), Modell mit Thinking Effort und Context Window, Zeitplan mit „Aktiv“ in einer Zeile. Aufklappbar steht dort
  der **mitgeschickte Hinweis** (E-114). Anlegen geht nur hier, nicht im Chat (E-134).
- **Tools** (E-155): je MCP-Server des Agenten seine Tools mit Haken und seiner Regel. Abgewählte Tools
  bekommt der Agent in den Läufen nicht – sie gelten wie „verbieten“, gleich welche Regel er hat. „Nur lesende“ lässt nur
  Tools an, die laut Server nichts ändern (z. B. beim Outlook-MCP alle Lese-Tools), „Alle“ macht alles wieder an. Beim
  Agenten verbotene Tools stehen ausgegraut da. Ein anderer Agent leert die Auswahl (V-113).
- **Zeitplan** (E-136):
  - **Einmalig** mit Datum und Uhrzeit. Nach dem Lauf ist die Aufgabe pausiert (V-68).
  - **Uhrzeit** an gewählten Wochentagen.
  - **Intervall**, alle 1 bis 10 080 Minuten. Der erste Lauf kommt einen vollen Abstand nach dem Start
    der App bzw. nach dem Speichern. Ändert sich der Abstand, zählt er neu.
- **Übersicht der Aufgabe** (E-165): im Kopf **Ausführen** (gesperrt, solange ein Lauf arbeitet oder wartet), der Stift
  zum **Bearbeiten** und „⋯“ mit **Pausieren/Fortsetzen** und **Löschen**; pausierte Aufgaben tragen die Marke „pausiert“.
  Darunter eine leise Zeile mit Zeitplan, nächstem Lauf, Agent · Modell, Projekt (Klick öffnet es) und der Zahl gesperrter
  Tools (Namen im Tooltip), dann der Prompt als Zitat – drei Zeilen, ein Klick zeigt alles.
- **Läufe** (E-137, E-153, E-165): der neueste oben und gleich aufgeklappt, gebaut wie die Karten im Postfach. Zugeklappt
  eine Zeile: Symbol des Stands (Kreisel, Schild „wartet“, Haken, Warnung, Kreuz), Zeit, erste Zeile des Ergebnisses und
  der Stand, wenn er nicht „fertig“ ist. Wartet ein Lauf, steht **„Öffnen“** gleich in der Zeile (E-154). Aufgeklappt die
  **Antwort**, dann **Öffnen**, Kopieren, **Ablauf** (Tool-Aufrufe wie im Chat), „von Hand“, „weitergeschrieben“, der
  Verbrauch und Löschen. Es werden 30 Läufe geladen, „Ältere zeigen“ lädt weitere (V-74).
- **Öffnen** zeigt den Lauf als Chat, in dem du **weiterschreiben** und **freigeben** kannst, oben mit der Leiste
  zurück zur Aufgabe und der Zahl gesperrter Tools (Namen im Tooltip). Die Freigaben stehen auch im Postfach.
- **Benachrichtigungen**: Wartet ein Lauf oder ist er fertig, fehlgeschlagen oder abgebrochen, kommt
  eine Windows-Benachrichtigung (wie bei Workflows, unten links einschalten). Ein Klick öffnet den Lauf.

Die Chats der Läufe stehen **nicht** in der Seitenleiste bei den Chats, auch nicht ihre Unter-Chats
(E-133). Sie erscheinen nur hier.

## Freigaben und Rückfragen: im Postfach (E-135, E-138)

Bei einem geplanten Lauf ist David nicht dabei. Deshalb landen Freigaben und Rückfragen im **Postfach**,
nicht im Chat. Der Agent wartet im Tool-Aufruf (E-54), bis David im Postfach entscheidet. Die Karte im Postfach
nennt den Lauf („Chat: Name · Zeit“), und ein Klick darauf öffnet ihn auf der Seite der geplanten Aufgabe.
Öffnet David den Lauf als Chat („Öffnen“ in der Zeile des Laufs), stehen Freigaben und Rückfragen dort wie in jedem
Chat, und er kann sie dort erledigen (E-154). Wo er entscheidet, ist gleich: Postfach und Chat zeigen denselben Eintrag.

**Ablehnen** beendet den Lauf nicht: Der Agent erfährt die Ablehnung und **macht ohne diesen Schritt
weiter** (E-138, wie bei Workflows). Im Postfach heißen die Knöpfe deshalb „Ablehnen“ und „Nicht
beantworten“ statt „Verwerfen (Aufgabe abbrechen)“. Wartet nach einem Neustart niemand mehr im Tool-Aufruf,
setzt die App den Lauf mit der Ablehnung als Nachricht fort (V-75).

Meldungen aus geplanten Läufen bleiben im Postfach offen, bis David sie gelesen hat, denn er war nicht dabei.

## Was der Agent bekommt

Mit dem Prompt geht dieser Hinweis mit (V-66). Er steht im Lauf unter der ersten Nachricht als „mitgeschickt“ (E-114):

> Dies ist ein Lauf der geplanten Aufgabe „Name“. Der Nutzer ist nicht dabei: Freigaben und Rückfragen
> landen in seinem Postfach, die Antwort kann dauern. Wird ein Vorschlag abgelehnt, wiederhole ihn nicht
> und suche keinen anderen Weg dafür. Antworte zum Schluss mit dem vollständigen Ergebnis – es steht in
> der Übersicht der Aufgabe.

Sonst arbeitet der Agent wie in einem Chat: mit seinen Tools (ohne die der Aufgabe weggenommenen), Skills und Regeln, und dem **Modell der Aufgabe**
(wie die Wahl im Chat, E-115; V-71). Ist ein Projekt gewählt, bekommt er den Projektkontext und die
Projekt-Werkzeuge (V-69). Darf er beauftragen, beauftragt er auch im Lauf (V-72). Die Beauftragten hängen
dann als Unter-Chats am Lauf; für sie gelten ihre eigenen Tools, die Sperre der Aufgabe nicht.

Zu **gesperrten Tools** bekommt der Agent keinen Text (V-114): Copilot bietet sie ihm gar nicht erst an
(`excludedTools`, wie bei „verbieten“). Ruft er eines doch auf, lehnt das Tool-Gateway ab mit „Das Tool … ist in dieser
Aufgabe gesperrt. Suche keinen anderen Weg dafür.“

## Was die App von sich aus tut

- **Läuft oder wartet der letzte Lauf noch**, entfällt der nächste Start. An der Aufgabe steht dann
  „… ausgelassen: Der letzte Lauf lief noch oder wartete auf dich.“ (V-67) „Ausführen“ ist in dieser
  Zeit gesperrt.
- **Einmalig**: Nach dem Start durch den Zeitplan ist die Aufgabe pausiert. Ein Zeitpunkt in der
  Vergangenheit lässt sich nicht aktiv speichern (V-68).
- **Gelöschtes Projekt**: Der Lauf arbeitet ohne Projekt, und an der Aufgabe steht ein Hinweis.
- **Gelöschter Agent**: Es gibt keinen Lauf, und an der Aufgabe steht „… ausgelassen: Den Agenten … gibt es nicht mehr“.
- **Löschen** einer Aufgabe nimmt alle Läufe mit, samt Arbeitsordnern. Arbeitet gerade ein Lauf, muss er
  zuerst abgebrochen werden.

## Aufbau

| Datei | Aufgabe |
|---|---|
| [gemeinsam/geplant.ts](../gemeinsam/geplant.ts) | Typen (Aufgabe mit gesperrten Tools und Zahl neuer Ausgaben, Zeitplan mit „einmalig“, Lauf), Hinweis an den Agenten |
| [server/datenbank/geplante-aufgaben.ts](../server/datenbank/geplante-aufgaben.ts) | Tabellen `geplante_aufgaben` (mit `gesperrte_tools`) und `geplante_laeufe` (welche Aufgabe gehört zu welchem Lauf, `gesehen`) |
| [server/geplant/geplant-dienst.ts](../server/geplant/geplant-dienst.ts) | Anlegen, Prüfen, Ausführen, Zeitsteuerung, Gesehen, Ergänzung des Chat-Dienstes (`vorNachricht`, `statusGeaendert`, `gesperrteTools`) |
| [server/gateway/gateway.ts](../server/gateway/gateway.ts) | `gesperrt` im Kontext: weggenommene Tools gelten wie „verbieten“ |
| [server/geplant/lauf-auswertung.ts](../server/geplant/lauf-auswertung.ts) | Stand und Ergebnis eines Laufs aus seinem Verlauf, ohne eigenes Protokoll |
| [server/zeitsteuerung/zeitsteuerung.ts](../server/zeitsteuerung/zeitsteuerung.ts) | Zeitpläne für Workflows und geplante Aufgaben (vorher unter `server/workflows/`, V-64) |
| [server/http/routen-geplant.ts](../server/http/routen-geplant.ts) | `/api/geplant` |
| [server/postfach/postfach-dienst.ts](../server/postfach/postfach-dienst.ts), [server/datenbank/postfach.ts](../server/datenbank/postfach.ts) | Läufe gehören ins Postfach, Ablehnen lässt den Agenten weitermachen |
| [oberflaeche/seiten/GeplantSeite.tsx](../oberflaeche/seiten/GeplantSeite.tsx) | die Seite: wählt zwischen Liste, Aufgabe, Formular und Lauf |
| [oberflaeche/komponenten/geplant/](../oberflaeche/komponenten/geplant/) | `AufgabenListe` (mittig, Zähler), `AufgabeUebersicht` (Aufgabe mit Läufen), `GeplantFormular` mit `ToolSperre`, `LaufKarte`, Lauf als Chat, Texte |
| [oberflaeche/komponenten/ZeitplanFelder.tsx](../oberflaeche/komponenten/ZeitplanFelder.tsx) | Zeitplan-Felder, auch im Start-Baustein der Workflows |

Ein Lauf ist eine Aufgabe mit der Herkunft `geplant`. So bekommt er alles vom Chat geschenkt: Warteschlange, Verlauf,
Verbrauch, Fortsetzen nach Neustart, Arbeitsordner und Unter-Chats.

## Getestet hier

- Nach dem Umbau am Abend: `npm run typpruefung`, `npm test` (220 Tests), Bau der Oberfläche mit Vite. Drei Tests sind
  neu: gesperrtes Tool im Lauf abgelehnt ohne Freigabe und nicht angeboten, im normalen Chat gilt die Regel des Agenten;
  neue Ausgaben zählen nur beendete Läufe bis zum Ansehen; Freigabe im Chat des Laufs (derselbe Eintrag wie im Postfach)
  lässt den Agenten das Tool ausführen. **Die neue Seite ist hier nicht im Browser angesehen worden** – bitte bei der
  Abnahme (Punkte 11–14) besonders darauf achten.
- Davor: `npm run typpruefung`, `npm test` (173 Tests). 8 davon stehen in [geplant.test.ts](../server/geplant/geplant.test.ts): Prüfen
  beim Anlegen; Lauf außerhalb der Chat-Liste, mit dem Modell der Aufgabe und dem sichtbar mitgeschickten Hinweis;
  Weiterschreiben; Freigabe im Postfach und Ablehnen, wobei der Agent reagiert; Meldungen bleiben offen;
  „einmalig“ pausiert nach dem Lauf, und ein wartender Lauf lässt den nächsten aus, mit Hinweis; Löschen;
  Ablehnen im Postfach nach einem Neustart. Weitere 5 stehen in
  [zeitsteuerung.test.ts](../server/zeitsteuerung/zeitsteuerung.test.ts): einmalig, verpasst, Wochentage,
  Intervall und Auslassen.
- Eine Kopie der App mit eigenen Daten in der Simulation, in Chrome durchgeklickt: Aufgabe mit jeder
  Zeitplan-Art anlegen, Jetzt ausführen, Feed („wartet auf dich“, „fertig“, Ablauf aufgeklappt), Lauf
  als Chat mit Fragedialog und „mitgeschickt“, Postfach mit dem Verweis auf den Lauf, Antworten im Postfach,
  „Nicht beantworten“ nach einem Neustart der App (der Agent macht weiter).
- **Nicht** getestet: echtes Copilot (E-40). Ob ein echtes Modell den Hinweis befolgt (nichts wiederholen,
  am Ende das ganze Ergebnis), zeigt erst die Abnahme. Ein Zeitplan-Start über Stunden ist hier nur mit verstellter Uhr
  getestet (in den Tests).

In der Simulation stellt der Agent bei „Rückfrage“ oder „neue Klasse“ den Fragedialog. Nach einem
„Nicht beantworten“ fragt er deshalb noch einmal, weil die Ablehnung „Deine Rückfrage … wurde nicht
beantwortet“ lautet: Das ist das Drehbuch, kein Fehler.

## Abnahme am Firmenrechner

1. `npm install` (keine neuen Pakete), `npm start`. **Geplante Aufgaben → Neue Aufgabe**: „Was steht
   heute an?“ an einen einfachen Agenten, Zeitplan **Intervall 5 Minuten**. Foto der Seite.
2. **Ausführen** → Karte „läuft“, dann „fertig“ mit der Antwort groß? „Ablauf“ aufklappen → Tools
   wie im Chat? Unter „Chats“ in der Seitenleiste steht der Lauf **nicht**?
3. **Öffnen** → Steht unter der ersten Nachricht „mitgeschickt“ mit dem Hinweis? Eine Frage nachschieben
   → Antwort kommt, die Karte zeigt die neue Antwort mit dem Vermerk „weitergeschrieben“?
4. Fünf Minuten warten (App offen lassen) → Kommt der Lauf von selbst, mit Windows-Benachrichtigung?
5. Eine Aufgabe, die etwas **mit Freigabe** tut (z. B. ADT anlegen in `$TMP`) → Freigabe im **Postfach**,
   „Geplante Aufgaben“ zeigt den roten Punkt? **Ablehnen** → Der Agent macht ohne den Schritt weiter, der
   Lauf endet mit „fertig“ und sagt, was er nicht tun durfte?
6. Während der Lauf auf dich wartet, ist das Intervall fällig → An der Aufgabe steht „… ausgelassen“?
7. **Einmalig** in zwei Minuten → startet einmal, danach „pausiert“?
8. **Uhrzeit** (z. B. Mo–Fr 08:00) → „Nächster Lauf“ stimmt? Am nächsten Morgen bei laufender App
   gestartet? War die App aus: kein Nachholen?
9. Aufgabe im Projekt → kennt der Lauf das Projekt („mitgeschickt: Projektkontext“)?
10. Einen Lauf löschen, dann die ganze Aufgabe löschen → weg, samt Arbeitsordnern?
11. **Seite ohne Leiste** (E-153): Stehen alle Aufgaben mittig untereinander? Foto. Nach einem fertigen Lauf: roter Punkt
    mit „1“ an der Aufgabe und rot „1“ in der Navigation? Aufgabe anklicken → alle Läufe, der neue mit Punkt; zurück →
    Punkt und Zahl in der Navigation weg?
12. **Freigabe im Chat** (E-154): Aufgabe mit Freigabe (wie Punkt 5) → Zeile des Laufs zeigt „wartet auf dich“ und „Öffnen“?
    „Öffnen“ → Freigabe-Karte im Chat, **Freigeben** → der Agent macht weiter, der Eintrag im Postfach ist erledigt?
13. **Tools wegnehmen** (E-155): Aufgabe mit dem Mail-Agenten (Outlook-MCP), unter „Tools“ **Nur lesende**
    → `mail_senden`, `entwurf_erstellen` usw. ohne Haken? Prompt „Schreib mir eine Mail mit der Zusammenfassung“ → der Agent
    sendet nicht, im Ablauf kein `outlook-mail_senden` (bzw. abgelehnt „in dieser Aufgabe gesperrt“), keine Freigabe im
    Postfach? Übersicht und Leiste im Lauf nennen die gesperrten Tools?
14. Derselbe Agent im **normalen Chat** → `mail_senden` geht dort wie gewohnt mit Freigabe?
