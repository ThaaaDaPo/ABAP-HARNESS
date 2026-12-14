# 15 – Projekte: Gedächtnis über Chats hinweg

Status: **gebaut am 2026-12-10, hier in der Simulation mit Chrome durchgeklickt. Die Abnahme am
Firmenrechner steht aus – die Checkliste steht unten.**
Grundlage: Auftrag David vom 2026-12-10, Entscheidungen E-125 bis E-131, Vorschläge V-58 bis V-63.
Am selben Tag nachgebessert: **Keep trägt das Objekt selbst in `sap-objekte.md` ein** (E-130), **Links
ausgebaut** – sie gehören in die Beschreibung (E-131).

## Das Problem

In Eclipse/ADT gibt es kein Projekt je Thema. Das „Projekt“ ist das ganze SAP-System, und `.md`-Dateien
kann man dort nicht ablegen. Deshalb steckte bisher alles, was man mit der KI geplant hatte, im Chatverlauf:

- Ein neuer Chat weiß nichts davon, und David muss alles noch einmal erklären.
- Ein langer Chat wird teuer, weil bei jeder Nachricht der ganze Verlauf mitgeht, und er wird unscharf,
  weil Copilot beim Zusammenfassen Details verliert.

## Die Lösung

Ein **Projekt** ist ein Thema mit eigenen Chats und einem **Gedächtnis aus Markdown-Dateien**, das für
alle Chats des Projekts gilt. Das Vorgehen ist dasselbe wie bei Claude Code in diesem Repository:

| Hier (Claude Code) | Im Projekt der App |
|---|---|
| `CLAUDE.md` – geht immer mit, kurz, Inhaltsverzeichnis und Stand | `PROJEKT.md` – geht ganz in jede Sitzung |
| `docs/06-entscheidungen.md` | `entscheidungen.md` |
| `docs/05-offene-fragen.md` | `offene-fragen.md` |
| Fachdokumente unter `docs/` | `notizen/<thema>.md` |
| – | `sap-objekte.md` – welche Objekte zum Projekt gehören (ersetzt die fehlende Projektgrenze in Eclipse) |
| – | `quellen/` – hochgeladene Unterlagen, nur lesen |
| Links in `CLAUDE.md` | Links (Confluence, Jira) in der Beschreibung, also in `PROJEKT.md` |

Credits spart das so: Immer mit geht nur die kurze `PROJEKT.md`. Alles andere liest der Agent erst, wenn
er es braucht (`projekt_lesen`, `projekt_suchen`). Ist ein Arbeitsschritt fertig, sichert „Stand sichern“
das Ergebnis ins Gedächtnis, und der nächste Schritt beginnt in einem neuen, kurzen Chat.

## Bedienung

- **Seitenleiste**: Über der Liste schaltet „Chats | Projekte“ um (E-126). Bei „Projekte“ heißt der Knopf
  oben **Neues Projekt**, und die Liste zeigt die Projekte. Ein Klick auf den Namen öffnet die
  Projektseite, der Pfeil klappt die Chats des Projekts auf (mit ihren Unter-Chats), und „+“ (beim
  Überfahren) legt einen Chat im Projekt an. Zugeklappt zeigt das Projekt einen roten Punkt bzw. einen
  Kreisel, wenn in einem seiner Chats ein Agent wartet bzw. arbeitet. Chats eines Projekts stehen nur
  dort, nicht bei den Chats.
- **Neues Projekt**: Name, Beschreibung, Instructions für das Projekt (optional), Dateien. Links zu
  Confluence oder Jira kommen in die Beschreibung (E-131). Die App legt den Ordner mit `PROJEKT.md` und
  den übrigen Dateien an.
- **Projektseite**: Links stehen Übersicht, Gedächtnis (jede Datei zum Ansehen und Bearbeiten, „+ Notiz“)
  und Quellen („+ Dateien“, ansehen, herunterladen, löschen). Die Übersicht zeigt Beschreibung,
  Instructions, Chats mit „Neuer Chat“ und aufklappbar,
  **was jeder Agent im Projekt zusätzlich bekommt** (Kontext und Werkzeuge, E-114). Bei mehr als 8 000
  Zeichen mahnt die Seite, `PROJEKT.md` zu kürzen.
- **Chat im Projekt**: Oben steht das Projekt (ein Klick öffnet die Projektseite) und **Stand sichern**.
  Unter der ersten Nachricht jeder Sitzung steht „mitgeschickt: Projektkontext (im Systemprompt)“,
  aufklappbar.

## Was der Agent bekommt

Hinter seinem Auftrag und seinen Instructions im Systemprompt
([projekt-kontext.ts](../server/projekte/projekt-kontext.ts)) stehen:

1. Name und Beschreibung des Projekts.
2. Die **Instructions des Projekts**. Sie gelten für jeden Agenten im Projekt (E-129).
3. Regeln für das Gedächtnis, passend zu seinen Werkzeugen: erst nachsehen, dann fragen; Entscheidungen
   sofort eintragen; beantwortete Fragen verschieben; SAP-Objekte festhalten; `PROJEKT.md` kurz halten
   und den Stand nachführen; kleine Änderungen mit `projekt_ersetzen`. Ohne Schreib-Werkzeuge heißt die
   Regel stattdessen: „Was festgehalten werden sollte, nenne in deiner Antwort.“
4. `PROJEKT.md` vollständig – mit der Beschreibung samt den Links darin.

Ändert David oder ein anderer Chat `PROJEKT.md`, während eine Sitzung läuft, geht der neue Stand mit der
nächsten Nachricht als „Hinweis der App“ mit, sichtbar unter der Nachricht (V-60). Hat der Agent die
Datei selbst geschrieben, kommt kein Hinweis. Ändert David Name, Beschreibung oder Instructions, bauen
sich die Sitzungen vor ihrer nächsten Nachricht neu auf.

Unter-Chats (beauftragte Agenten) und Workflows, die aus einem Projekt-Chat kommen, arbeiten im selben
Projekt (V-63). Der Sprachassistent bekommt den Projektkontext nicht: Er redet nur, und die Arbeit macht
der Agent des Chats.

## Projekt-Werkzeuge (E-128, V-59)

| Werkzeug | Was |
|---|---|
| `projekt_lesen` | Datei lesen (Gedächtnis oder Quelle, bei Word/Excel der ausgelesene Text), in Stücken zu 400 Zeilen; ohne Datei: Liste aller Dateien |
| `projekt_suchen` | Text in allen Dateien suchen → Datei, Zeile, Zeile als Text |
| `projekt_schreiben` | Markdown-Datei anlegen oder ganz ersetzen – nur im Projekt selbst oder unter `notizen/` |
| `projekt_ersetzen` | Eine Stelle ersetzen (muss genau einmal vorkommen) |

Der Agent schreibt ohne Freigabe und ohne Undo (E-128). Jeder Aufruf steht wie jedes Tool im
Prozess des Chats. Auf der **Agenten-Seite** stehen die Werkzeuge mit ihrer Beschreibung (so bekommt sie
das Modell) unter „Eingebaute Werkzeuge“, je mit Regel (seit E-162: Verbieten = abgeschaltet, auch Freigabe möglich). Bestehende Agenten haben alle vier, der Sprachassistent
keins. Außerhalb von Projekten bekommt kein Agent eines davon.

Grenzen: Gelesen wird nur innerhalb des Projektordners, geschrieben nur `.md` im Projekt bzw. unter
`notizen/`. Quellen sind schreibgeschützt.

## SAP-Objekte bei Keep (E-130)

Behält David im Projekt-Chat eine ADT-Änderung (**Keep**, E-109), trägt die App das Objekt selbst in
`sap-objekte.md` ein – ohne KI, denn Name, Art und Paket stehen im Änderungssatz:

```
| ZCL_RECHNUNG | CLAS/OC | ZRECH | (von der App bei Keep am 2026-12-10 eingetragen, Rolle noch offen) |
```

Die Zeile kommt hinter die letzte Zeile der Tabelle; fehlt die Tabelle, legt die App eine neue an. Steht
das Objekt schon drin (erste Spalte, Groß/Klein egal), passiert nichts. Die **Rolle im Projekt** kennt
die App nicht – die ergänzt der Agent (die Regeln im Kontext sagen ihm das) oder David. Das gilt auch für
Keep in einem Unter-Chat eines Projekt-Chats. Sichtbar ist es in der Keep-Meldung im Chat („… steht
jetzt in sap-objekte.md des Projekts.“), und der Agent bekommt denselben Satz mit seinem Keep-Hinweis.
Scheitert nur das Schreiben der Datei, steht das in der Meldung; der Keep in SAP gilt trotzdem.

## Links (E-131)

Eine eigene Liste von Links gibt es nicht mehr. Links zu Confluence oder Jira schreibt David in die
**Beschreibung**; sie stehen damit in `PROJEKT.md`, also im Kontext jedes Agenten. Was der Agent dort
findet, hält er im Gedächtnis fest, damit der nächste Chat es nicht noch einmal lesen muss.

**Wichtig:** Selbst ins Internet darf ein Agent nicht (die App lehnt das ab). Lesen kann er einen Link nur
über einen MCP-Server, der Jira bzw. Confluence anbindet und dem Agenten zugewiesen ist. Ohne den bleibt
der Link ein Hinweis für David – den Inhalt dann als Datei hochladen oder in eine Notiz kopieren.

## Aufbau

| Datei | Aufgabe |
|---|---|
| [gemeinsam/projekt.ts](../gemeinsam/projekt.ts) | Typen, Namen der Werkzeuge, `PROJEKT.md` |
| [server/datenbank/projekte.ts](../server/datenbank/projekte.ts) | Tabelle `projekte`; `aufgaben.projekt_id`, `agenten.projekt_tools` |
| [server/projekte/projekt-ordner.ts](../server/projekte/projekt-ordner.ts) | Ordner, Vorlagen, Lesen/Schreiben/Suchen mit Pfadprüfung |
| [server/projekte/projekt-kontext.ts](../server/projekte/projekt-kontext.ts) | Text für den Systemprompt |
| [server/projekte/projekt-werkzeuge.ts](../server/projekte/projekt-werkzeuge.ts) | die vier Werkzeuge |
| [server/projekte/sap-objekte.ts](../server/projekte/sap-objekte.ts) | `sap-objekte.md` nach Keep ergänzen (E-130), aufgerufen aus [aenderungen-dienst.ts](../server/adt/aenderungen-dienst.ts) |
| [server/projekte/projekt-dienst.ts](../server/projekte/projekt-dienst.ts) | Verwaltung; Ergänzung des Chat-Dienstes (`systemZusatz`, `vorNachricht`, `zusatzWerkzeuge`) |
| [server/http/routen-projekte.ts](../server/http/routen-projekte.ts) | `/api/projekte` |
| [oberflaeche/komponenten/ProjektListe.tsx](../oberflaeche/komponenten/ProjektListe.tsx) | Projekte in der Seitenleiste |
| [oberflaeche/seiten/ProjektSeite.tsx](../oberflaeche/seiten/ProjektSeite.tsx), [komponenten/projekt/](../oberflaeche/komponenten/projekt/) | Projektseite, neues Projekt, Datei-Ansicht |
| [oberflaeche/komponenten/agent/AgentFormular.tsx](../oberflaeche/komponenten/agent/AgentFormular.tsx) | Projekt-Werkzeuge auf der Agenten-Seite (unter „Eingebaute Werkzeuge“, seit E-162) |

Nebenbei korrigiert: Lange Beschreibungen unter Haken (z. B. bei Workflows auf der Agenten-Seite) liefen
über den rechten Rand hinaus, weil `.haken` nicht umbricht und Fieldsets mit dem Inhalt wachsen.

## Getestet hier

- `npm run typpruefung`, `npm test` (160 Tests, davon 9 in
  [projekte.test.ts](../server/projekte/projekte.test.ts)): Ordner mit Vorlagen; Kontext im Systemprompt
  und sichtbar im Verlauf; Werkzeuge nach Agenten-Seite; normale Chats ohne Kontext; schreiben, ersetzen,
  lesen, suchen samt Grenzen (keine Quellen, kein `..`, nur `.md`); geänderte `PROJEKT.md` als Hinweis,
  kein Hinweis, wenn der Agent selbst schrieb; `sap-objekte.md` nach Keep (Zeile an der richtigen
  Stelle, keine Dopplung, neue Tabelle; nur im Projekt-Chat und seinen Unter-Chats); Unter-Chats im
  Projekt; Löschen mit Chats und Ordner.
- Eine Kopie der App mit eigenen Daten in der Simulation, in Chrome durchgeklickt: Projekt mit Datei
  anlegen, Projektseite, Chat im Projekt mit sichtbarem Projektkontext, „Stand sichern“ (das
  Drehbuch ruft `projekt_lesen` und zweimal `projekt_ersetzen` auf, die Projektseite zeigt den neuen
  Stand), Umschalter Chats/Projekte, Agenten-Seite.
- **Nicht** getestet: Keep mit echtem SAP (der Eintrag hängt am Änderungsdienst, der hier nur ohne SAP
  läuft), echtes Copilot (E-40), also auch nicht, wie gut ein echtes Modell das Gedächtnis pflegt.

In der Simulation lösen „merk dir“, „halte fest“ und „Projektgedächtnis“ (also auch „Stand sichern“)
die Projekt-Werkzeuge aus.

## Abnahme am Firmenrechner

1. `npm install` (keine neuen Pakete), `npm start`. In der Seitenleiste auf **Projekte** umschalten →
   „Neues Projekt“. Projekt mit Beschreibung (gern mit einem Confluence- oder Jira-Link darin),
   Instructions (z. B. Paket und Präfix) und einer Word-Datei anlegen. Foto der Projektseite.
2. **Neuer Chat** im Projekt. Fragen: „Worum geht es im Projekt?“ → Weiß der Agent es, ohne dass du es
   erklärst? Steht unter deiner Nachricht „Projektkontext (im Systemprompt)“? Hat der Agent einen
   Jira-/Confluence-MCP-Server: Liest er den Link aus der Beschreibung und hält das Wichtige fest?
3. Eine Entscheidung treffen („Wir nehmen ALV statt Smartform“) → Trägt der Agent sie **von selbst** in
   `entscheidungen.md` ein? Auf der Projektseite nachsehen.
4. Den Agenten etwas mit ADT anlegen oder ändern lassen, dann **Keep** → Steht in der Keep-Meldung
   „… steht jetzt in sap-objekte.md des Projekts“? Steht das Objekt mit Art und Paket in
   `sap-objekte.md` (E-130)? Ein zweites Keep am selben Objekt → keine zweite Zeile.
5. **Stand sichern** → `PROJEKT.md` aktualisiert, Rolle des Objekts in `sap-objekte.md` ergänzt? Dann
   einen **neuen Chat** im Projekt: „Wo stehen wir?“ → Weiß er es ohne Erklärung? Verbrauch beider Chats
   vergleichen (Foto der Zeile unter der Antwort).
6. In `PROJEKT.md` auf der Projektseite etwas ändern, im offenen Chat weiterschreiben → steht darunter
   „Hinweis der App: PROJEKT.md wurde inzwischen geändert …“?
7. Agenten-Seite: Bei einem Agenten `projekt_schreiben` und `projekt_ersetzen` abhaken → im Projekt-Chat
   schreibt er nichts mehr ins Gedächtnis und nennt stattdessen, was festzuhalten wäre?
8. Einen Orchestrator im Projekt-Chat einen Agenten beauftragen lassen → kennt der Beauftragte das
   Projekt (Unter-Chat öffnen, „mitgeschickt“ ansehen)?
9. Auf **Chats** umschalten: Sind die Projekt-Chats dort **nicht** zu sehen? „Neuer Chat“ legt einen Chat
   ohne Projekt an? Keep in einem Chat ohne Projekt → keine Zeile in irgendeiner `sap-objekte.md`.
10. Projekt löschen → Chats, Ordner (`<workspace>\projekte\<id>`) weg?
