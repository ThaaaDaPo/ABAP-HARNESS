# 16 – Geplante Aufgaben: ein Prompt nach Zeitplan

Status: **gebaut am 2026-12-13, hier in der Simulation mit Chrome durchgeklickt. Die Abnahme am
Firmenrechner steht aus – die Checkliste steht unten.**
Grundlage: Auftrag David vom 2026-12-13, Entscheidungen E-132 bis E-138, Vorschläge V-64 bis V-75.

## Wozu

Workflows sind noch sehr experimentell. Viele kleine Abläufe brauchen keinen Builder, nur einen Prompt,
der zu einer festen Zeit läuft, so wie bei den geplanten Aufgaben in ChatGPT und Claude. Beispiele: „Fasse jeden
Morgen die offenen Transporte zusammen“ oder „Schreib am Freitag den Wochenbericht“.

Eine **geplante Aufgabe** besteht aus Name, Prompt, Agent, Modell, Projekt (optional) und Zeitplan. Jeder
Lauf ist ein **eigener Chat** mit diesem Agenten, und der Prompt ist seine erste Nachricht.

Wie Workflows laufen geplante Aufgaben **nur, solange die App läuft**, und was verpasst wurde, wird **nicht
nachgeholt** (E-132, wie E-70).

## Bedienung

- **Navigation → Geplante Aufgaben** (nach Workflows). Links steht **Neue Aufgabe** mit der Liste darunter: Name,
  Zeitplan oder „pausiert“. Ein Kreisel zeigt einen laufenden Lauf, ein roter Punkt einen, der auf dich wartet. „!“
  heißt, es gibt einen Hinweis (z. B. „ausgelassen“). Rechts steht die gewählte Aufgabe (E-137).
- **Neue Aufgabe / Bearbeiten**: Name, Prompt, Agent (ohne Sprachassistent), Projekt (optional), Modell
  mit Thinking Effort und Context Window, Zeitplan, „Aktiv“. Aufklappbar steht dort, **was der Agent
  zusätzlich bekommt** (der Hinweis unten, E-114). Anlegen geht nur hier, nicht im Chat (E-134).
- **Zeitplan** (E-136):
  - **Einmalig** mit Datum und Uhrzeit. Nach dem Lauf ist die Aufgabe pausiert (V-68).
  - **Uhrzeit** an gewählten Wochentagen.
  - **Intervall**, alle 1 bis 10 080 Minuten. Der erste Lauf kommt einen vollen Abstand nach dem Start
    der App bzw. nach dem Speichern. Ändert sich der Abstand, zählt er neu.
- **Übersicht der Aufgabe**: oben die Knöpfe **Jetzt ausführen** (gesperrt, solange ein Lauf arbeitet oder wartet),
  **Bearbeiten**, **Pausieren/Aktivieren** und **Löschen**. Darunter stehen Zeitplan, nächster Lauf, Agent, Projekt und
  der letzte Lauf, dann der Prompt (aufklappbar).
- **Ausgaben** (E-137): ein Feed, der neueste Lauf oben. Jede Karte zeigt Zeit, Stand („läuft“,
  „wartet auf dich“, „fertig“, „fehlgeschlagen“, „abgebrochen“), ob er von Hand gestartet wurde, und den
  Verbrauch. Die **Antwort steht groß**, der **Ablauf ist aufklappbar** (Tool-Aufrufe wie im Chat). Wartet
  ein Lauf, steht dort „Wartet auf deine Entscheidung im Postfach“ mit „Zum Postfach“. Dazu gibt es Kopieren
  und Löschen je Lauf. Es werden 30 Läufe geladen, „Ältere zeigen“ lädt weitere (V-74).
- **Öffnen** zeigt den Lauf als Chat, in dem du **weiterschreiben** kannst, oben mit der Leiste „Zurück
  zur Aufgabe“. Danach zeigt die Karte die letzte Antwort mit dem Vermerk, dass weitergeschrieben wurde (V-65).
- **Benachrichtigungen**: Wartet ein Lauf oder ist er fertig, fehlgeschlagen oder abgebrochen, kommt
  eine Windows-Benachrichtigung (wie bei Workflows, unten links einschalten). Ein Klick öffnet den Lauf.

Die Chats der Läufe stehen **nicht** in der Seitenleiste bei den Chats, auch nicht ihre Unter-Chats
(E-133). Sie erscheinen nur hier.

## Freigaben und Rückfragen: im Postfach (E-135, E-138)

Bei einem geplanten Lauf ist David nicht dabei. Deshalb landen Freigaben und Rückfragen im **Postfach**,
nicht im Chat. Der Agent wartet im Tool-Aufruf (E-54), bis David im Postfach entscheidet. Die Karte im Postfach
nennt den Lauf („Chat: Name · Zeit“), und ein Klick darauf öffnet ihn auf der Seite der geplanten Aufgabe.
Öffnet David den Lauf als Chat, sieht er die Freigabe auch dort und kann sie dort erledigen (V-70).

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

Sonst arbeitet der Agent wie in einem Chat: mit seinen Tools, Skills und Regeln, und dem **Modell der Aufgabe**
(wie die Wahl im Chat, E-115; V-71). Ist ein Projekt gewählt, bekommt er den Projektkontext und die
Projekt-Werkzeuge (V-69). Darf er beauftragen, beauftragt er auch im Lauf (V-72). Die Beauftragten hängen
dann als Unter-Chats am Lauf.

## Was die App von sich aus tut

- **Läuft oder wartet der letzte Lauf noch**, entfällt der nächste Start. An der Aufgabe steht dann
  „… ausgelassen: Der letzte Lauf lief noch oder wartete auf dich.“ (V-67) „Jetzt ausführen“ ist in dieser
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
| [gemeinsam/geplant.ts](../gemeinsam/geplant.ts) | Typen (Aufgabe, Zeitplan mit „einmalig“, Lauf), Hinweis an den Agenten |
| [server/datenbank/geplante-aufgaben.ts](../server/datenbank/geplante-aufgaben.ts) | Tabellen `geplante_aufgaben` und `geplante_laeufe` (welche Aufgabe gehört zu welchem Lauf) |
| [server/geplant/geplant-dienst.ts](../server/geplant/geplant-dienst.ts) | Anlegen, Prüfen, Ausführen, Zeitsteuerung, Ergänzung des Chat-Dienstes (`vorNachricht`, `statusGeaendert`) |
| [server/geplant/lauf-auswertung.ts](../server/geplant/lauf-auswertung.ts) | Stand und Ergebnis eines Laufs aus seinem Verlauf, ohne eigenes Protokoll |
| [server/zeitsteuerung/zeitsteuerung.ts](../server/zeitsteuerung/zeitsteuerung.ts) | Zeitpläne für Workflows und geplante Aufgaben (vorher unter `server/workflows/`, V-64) |
| [server/http/routen-geplant.ts](../server/http/routen-geplant.ts) | `/api/geplant` |
| [server/postfach/postfach-dienst.ts](../server/postfach/postfach-dienst.ts), [server/datenbank/postfach.ts](../server/datenbank/postfach.ts) | Läufe gehören ins Postfach, Ablehnen lässt den Agenten weitermachen |
| [oberflaeche/seiten/GeplantSeite.tsx](../oberflaeche/seiten/GeplantSeite.tsx) | die Seite: Liste, Übersicht, Feed |
| [oberflaeche/komponenten/geplant/](../oberflaeche/komponenten/geplant/) | Formular, Karte je Lauf, Lauf als Chat, Texte |
| [oberflaeche/komponenten/ZeitplanFelder.tsx](../oberflaeche/komponenten/ZeitplanFelder.tsx) | Zeitplan-Felder, auch im Start-Baustein der Workflows |

Ein Lauf ist eine Aufgabe mit der Herkunft `geplant`. So bekommt er alles vom Chat geschenkt: Warteschlange, Verlauf,
Verbrauch, Fortsetzen nach Neustart, Arbeitsordner und Unter-Chats.

## Getestet hier

- `npm run typpruefung`, `npm test` (173 Tests). 8 davon stehen in [geplant.test.ts](../server/geplant/geplant.test.ts): Prüfen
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
2. **Jetzt ausführen** → Karte „läuft“, dann „fertig“ mit der Antwort groß? „Ablauf“ aufklappen → Tools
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
