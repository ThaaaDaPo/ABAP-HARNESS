# 19 – Outlook-MCP (E-Mail, Kalender, Aufgaben)

Status: **gebaut am 2026-12-13, hier mit Tests gegen das Übungspostfach und mit einer Probe-Instanz der App
geprüft. Das echte Outlook (COM, `outlook.ps1`) ließ sich hier nicht ausführen – es gibt auf dem Privatrechner
weder Windows noch PowerShell. Die Abnahme am Firmenrechner steht aus; die Checkliste steht unten.**
Grundlage: Auftrag David vom 2026-12-13, Entscheidungen E-149 bis E-152, Vorschläge V-99 bis V-109.

## Wozu

Neben dem ADT-MCP ist ein zweiter Server fest eingebaut: **Outlook**. Damit lesen Agenten Mails, schreiben
Entwürfe oder senden, ordnen das Postfach, pflegen den Kalender, beantworten Einladungen, suchen freie Zeiten
und pflegen Aufgaben. Was ein Agent davon ohne Rückfrage darf, stellt David je Agent über die Regeln ein (E-150).

## Wie es funktioniert

- Code: [mcp/outlook/](../mcp/outlook/), App-Seite: `server/outlook/`, Formular:
  `oberflaeche/komponenten/OutlookEinstellungen.tsx`.
- **Nur das klassische Outlook** für den Desktop. Das „neue Outlook“ hat keine COM-Schnittstelle (E-149).
- Angemeldet wird nicht: Die App benutzt das Postfach, das in Outlook offen ist, und nur das eigene (E-152).
- Die Tools ([werkzeuge-mail.ts](../mcp/outlook/werkzeuge-mail.ts), [-kalender](../mcp/outlook/werkzeuge-kalender.ts),
  [-aufgaben](../mcp/outlook/werkzeuge-aufgaben.ts)) prüfen die Eingaben und sprechen eine **Gegenstelle** an:
  - **Outlook**: [outlook-gegenstelle.ts](../mcp/outlook/outlook-gegenstelle.ts) schickt Aufträge über
    [bruecke.ts](../mcp/outlook/bruecke.ts) an [outlook.ps1](../mcp/outlook/outlook.ps1). Das Skript läuft in
    Windows PowerShell 5.1, bleibt offen und steuert Outlook über COM. Ein natives npm-Paket (winax) ist nicht
    nötig (V-99).
  - **Übungspostfach**: [simulierte-gegenstelle.ts](../mcp/outlook/simulierte-gegenstelle.ts) mit Beispieldaten
    ([uebungsdaten.ts](../mcp/outlook/uebungsdaten.ts)) in `daten/outlook/uebungspostfach.json`. Hinaus geht nichts.
- Umgeschaltet wird auf **MCP-Server → Outlook** (Standard: Übungspostfach). Der Outlook-MCP fragt die Einstellung
  bei jedem Aufruf bei der App ab, das Umschalten gilt also auch in laufenden Chats sofort (V-100). Dort gibt es auch
  **Verbindung testen**: Konto, Postfach, Outlook-Version, Posteingang.
- Die Einrichtungsseite zeigt eine Zeile „Outlook“.

### Brücke zu PowerShell (V-99)

- Start: `powershell.exe -NoProfile -NonInteractive -Command "… [ScriptBlock]::Create([IO.File]::ReadAllText('…outlook.ps1')) '<pipe>'"`.
  Das Skript wird nicht über `-File` gestartet: Eine aus dem ZIP entpackte Datei trägt die Herkunft „Internet“,
  und eine Ausführungsrichtlinie *RemoteSigned* würde sie ablehnen. `-EncodedCommand` melden Virenscanner gern
  als verdächtig.
- Aufträge und Antworten laufen über eine **Named Pipe** (`\\.\pipe\abap-harness-outlook-<zufall>`), je Zeile
  JSON in Base64. Nicht über stdin: Windows PowerShell liest bei `-Command` eine umgeleitete Eingabe selbst mit
  und würde dem Skript Zeilen wegnehmen.
- Je Auftrag höchstens **120 Sekunden**. Danach wird der Prozess beendet, und der nächste Auftrag startet einen
  neuen. Die Meldung an den Agenten sagt: erst nachsehen, ob der Schritt passiert ist, dann ggf. wiederholen
  (V-108). Häufige COM-Fehler bekommen einen Satz, was zu tun ist (Rechte, kein klassisches Outlook, Outlook
  beschäftigt).

## Die Tools

Tool-Namen für den Agenten: `outlook-<tool>`, in der Agenten-Datei `outlook/<tool>`. Ohne eigene Regel gilt wie
bei jedem Server **„Freigabe nötig“** (E-151).

| Tool | Was es tut | nur lesend | geht hinaus |
|---|---|---|---|
| `ordner_auflisten` | Mail-Ordner mit Anzahl ungelesen/gesamt | ja | |
| `mails_suchen` | Ordner, Text, Absender, ungelesen, seit/bis, neueste zuerst | ja | |
| `mail_lesen` | Kopf, Empfänger, Anhänge, Text; bleibt ungelesen | ja | |
| `anhang_speichern` | Anhänge in den Arbeitsordner (`outlook/anhaenge/`) | ja (Outlook unverändert) | |
| `entwurf_erstellen` | Entwurf in „Entwürfe“, auch als Antwort/Weiterleitung | | |
| `mail_senden` | sendet: neu, Antworten, Allen antworten, Weiterleiten | | **ja** |
| `mail_verschieben` | in einen Ordner; neue id | | |
| `mail_markieren` | gelesen/ungelesen, Kennzeichnung, Kategorien | | |
| `mail_loeschen` | nach „Gelöschte Elemente“ | | |
| `ordner_anlegen` | neuer Mail-Ordner | | |
| `person_finden` | Adressbuch der Firma und eigene Kontakte | ja | |
| `termine_lesen` | Zeitraum (Standard: 7 Tage), Serien aufgelöst | ja | |
| `termin_lesen` | ein Termin mit Teilnehmern und Text | ja | |
| `termin_anlegen` | eigener Termin ohne Teilnehmer | | |
| `besprechung_senden` | Besprechung mit Teilnehmern, Einladung geht sofort | | **ja** |
| `termin_aendern` | ändern; eigene Besprechung → Aktualisierung an alle | | bei eigener Besprechung |
| `termin_loeschen` | löschen; eigene Besprechung → Absage an alle | | bei eigener Besprechung |
| `einladung_beantworten` | annehmen, mit Vorbehalt, ablehnen (+ Text) | | **ja** |
| `freie_zeiten_finden` | gemeinsam freie Zeiten (eigener Kalender + Frei/Gebucht anderer) | ja | |
| `aufgaben_lesen` | Outlook-Aufgaben | ja | |
| `aufgabe_anlegen` | neue Aufgabe | | |
| `aufgabe_erledigen` | als erledigt markieren | | |

Beispiel für die Regeln eines Agenten, der lesen und Entwürfe schreiben darf, aber nur mit Freigabe senden:

```yaml
regeln:
  outlook/*: freigabe
  outlook/mails_suchen: erlauben
  outlook/mail_lesen: erlauben
  outlook/anhang_speichern: erlauben
  outlook/termine_lesen: erlauben
  outlook/freie_zeiten_finden: erlauben
  outlook/person_finden: erlauben
  outlook/entwurf_erstellen: melden
```

### Regeln in den Tools selbst (nicht im Prompt)

- **Anhänge zum Senden** nur aus dem Arbeitsordner der Aufgabe (Pfad relativ dazu), z. B. eine angehängte Datei
  aus `eingaben/`. Gespeicherte Anhänge überschreiben nichts, sondern bekommen „(2)“ (V-102).
- **Empfänger** müssen eindeutig sein (volle Adresse oder eindeutiger Name im Adressbuch), sonst wird nicht
  gesendet. Der Hinweis nennt `person_finden`.
- **Antworten und Weiterleiten**: Den Text setzt das Tool über das Zitat. Signatur und Zitat setzt Outlook selbst,
  und die Schrift folgt Davids Einstellung (V-103). Das Ergebnis nennt, an wen die Mail ging, auch wenn Outlook
  die Empfänger gesetzt hat (E-114).
- **Fremde Besprechungen**: Betreff, Zeit, Ort und Text ändert nur der Organisator. Absagen geht nur über
  `einladung_beantworten` (V-105).
- **Zeiten** sind Ortszeit, z. B. `2026-12-14T10:00`. Die Kalender-Tools nennen „Heute ist …“, weil der Agent das
  Datum sonst nicht sicher kennt. `bis` mit nur einem Datum heißt „bis Ende dieses Tages“. Bei ganztägigen
  Terminen ist `ende` der letzte Tag (V-106).

## Was David bei Outlook wissen muss

- **Sicherheitsabfrage von Outlook** („Ein Programm versucht, auf E-Mail-Adressinformationen zuzugreifen …“):
  Ist der Virenschutz aktuell, kommt sie nicht. Kommt sie doch, wartet der Agent, bis zugelassen ist, höchstens
  120 Sekunden.
- Outlook und die App müssen mit **denselben Rechten** laufen (nicht eins „als Administrator“), sonst Fehler 80080005.
- Ist Outlook zu, startet COM es ohne Fenster.
- Die App braucht **Windows PowerShell** im vollen Sprachmodus. Steht PowerShell per Firmenrichtlinie im
  eingeschränkten Modus (*ConstrainedLanguage*), geht COM nicht. „Verbindung testen“ zeigt dann die Meldung von
  PowerShell.

## Getestet (hier, ohne Outlook)

- `mcp/outlook/outlook.test.ts`: alle Tools gegen das Übungspostfach, darunter Antwort mit Zitat, unbekannte
  Empfänger, Anhänge außerhalb des Arbeitsordners, neue id nach dem Verschieben, Regeln für fremde und eigene
  Besprechungen, Einladung über die Mail beantworten, freie Zeiten (rechnerisch und als Tool), Zeitangaben.
- `mcp/outlook/bruecke.test.ts`: Protokoll der Brücke mit einem Stellvertreter-Prozess statt PowerShell
  (Umlaute, Fehler, Absturz mit Fehlerausgabe, Zeitüberschreitung und Neustart, fehlendes PowerShell).
- `server/outlook/outlook.test.ts`: eingebauter Server mit 22 Tools, Zugangsdatei, echter MCP-Prozess über die
  interne Route, Umschalten im laufenden Prozess.
- Probe-Instanz der App (Simulation, eigener Datenordner): Seite MCP-Server, Verbindung testen, Einrichtung.
- **Nicht** getestet: `outlook.ps1` selbst. Es wurde nicht einmal von einem PowerShell-Parser gelesen, nur
  sorgfältig durchgesehen. Ebenso nicht: Signatur über den Inspector, Datumsfilter für Serien (Ländereinstellung),
  Frei/Gebucht, Antworten auf Einladungen mit `Respond`. Das zeigt erst die Abnahme.

## Abnahme am Firmenrechner

1. `npm install` (keine neuen Pakete), `npm start`. **MCP-Server → Outlook (E-Mail, Kalender)**: Es steht
   „eingebaut“ daneben, und es gibt 22 Tools? Mit **Übungspostfach** → **Verbindung testen** → „Verbunden: Ich
   (Übungspostfach) …“?
2. Auf **Outlook** umschalten (Outlook ist offen) → **Verbindung testen** → Name, Adresse, Postfach,
   Outlook-Version, Zahl ungelesener Mails stimmen? Kommt eine Meldung (Ausführungsrichtlinie, Sprachmodus,
   80080005 …), bitte ein Foto davon.
3. **Agenten**: Einem Test-Agenten „Outlook“ anhaken. Unter Regeln stehen alle 22 Tools auf „Freigabe nötig“?
   Lesende Tools auf „Erlauben“ stellen.
4. Chat: „Welche ungelesenen Mails habe ich?“ Die Liste stimmt mit Outlook überein (Absender mit Adresse, Datum,
   Betreff)? Die Mails bleiben in Outlook ungelesen?
5. „Lies die Mail von … ganz und speichere den Anhang.“ Ist der Text vollständig und lesbar (Umlaute)? Liegt die
   Datei im Arbeitsordner unter `outlook/anhaenge/` und lässt sich öffnen?
6. „Schreib einen Entwurf an mich selbst mit Betreff Test und Text …“ In Outlook unter Entwürfe: **Signatur**
   darunter, Schrift wie sonst, Absätze richtig? Foto.
7. „Antworte auf die Mail … mit …“ (an dich selbst oder einen Kollegen, der Bescheid weiß). Die Freigabe-Karte zeigt
   den Text? Nach dem Freigeben: Die Antwort in „Gesendete Elemente“ hat den Text **über dem Zitat**, AW: und die
   Signatur?
8. „Was steht diese Woche in meinem Kalender?“ Stimmen die Termine, auch **Serientermine** (z. B. Daily)? Uhrzeiten
   richtig? Fehlt einer, bitte notieren, welcher (Hinweis auf den Datumsfilter, Ländereinstellung).
9. „Trag mir morgen 7:00–7:30 ‚Test Harness‘ ein“ → im Kalender? Dann „verschieb ihn auf 7:30“ → Dauer bleibt? Dann
   „lösch ihn“.
10. „Wann haben ich und <Kollege> nächste Woche eine Stunde gemeinsam frei?“ Plausibel im Vergleich mit dem
    Terminplanungs-Assistenten von Outlook?
11. Eine echte Einladung (z. B. von dir an dich aus einem zweiten Konto, oder eine harmlose) mit
    `einladung_beantworten` **mit Vorbehalt** annehmen. Antwort beim Organisator, Termin im Kalender auf „mit
    Vorbehalt“?
12. „Welche Aufgaben habe ich offen?“ und eine Aufgabe anlegen und erledigen → in Outlook/To Do sichtbar?
13. Outlook schließen, dann eine Mail suchen lassen: Geht es (Outlook startet unsichtbar), oder kommt eine
    verständliche Meldung? Outlook wieder öffnen.
14. Kommt bei einem Schritt die **Sicherheitsabfrage** von Outlook? Wenn ja, bei welchem (Foto)?

## Offen / später (Vorschläge)

- `entwurf_senden` (vorhandenen Entwurf senden) und `entwurf_aendern` gibt es noch nicht (V-109).
- Teilnehmer einer eigenen Besprechung ändern, Serien anlegen, Kontakte anlegen, freigegebene Postfächer (E-152:
  vorerst nur das eigene).
