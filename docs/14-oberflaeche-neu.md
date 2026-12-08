# 14 – Neue Oberfläche: dunkel, Chat mit Prozess, Sprechen im Chat

Status: **gebaut am 2026-12-08, auf dem Privatrechner in der Simulation mit Chrome durchgeklickt.
Die Abnahme am Firmenrechner steht noch aus – die Checkliste steht unten.**
Grundlage: Auftrag David vom 2026-12-08, Entscheidungen E-107 bis E-114, Vorschläge V-45 bis V-52.

## Was sich ändert

| Bereich | Vorher | Jetzt |
|---|---|---|
| Aussehen | hell, weiß/blau | **dunkel** nach dem Vorbild von Claude und ChatGPT im Dark Mode, Grundschrift 14 px, warmer Akzent nur sparsam (E-113) |
| Navigation | schmale Leiste mit Text, Chat-Liste als eigene Spalte | **eine Seitenleiste** wie bei ChatGPT: „Neuer Chat“, Seiten mit Symbol, darunter alle Chats (E-113) |
| Sprechen | eigene Seite „Sprechen“, nur reden | **Mikrofon im Chat**; der Sprachassistent gibt Arbeit an den Agenten des Chats weiter (E-112) |
| Chat-Verlauf | Tool-Karten, Texte und Antworten gleich groß untereinander | **Runden**: deine Nachricht → leise Prozess-Zeile (aktuelle Aktion, aufklappbar zum ganzen Verlauf) → **Antwort** groß → Code-Änderungen (E-107) |
| Code-Änderungen | Karte je Speichern mit Vergleich und „Rückgängig“ | **unter der Antwort**: Objektname, +/− Zeilen, aufklappbar zum Vergleich, **Keep** und **Undo** (E-108, E-109) |
| Rückfragen | Text im Verlauf, Antwort im Eingabefeld | **Fragedialog im Chat**: bis zu 4 Fragen, Vorschläge zum Anklicken, eigene Antwort immer möglich (E-110) |
| Modell | Auswahlfelder über dem Chat | **unter dem Eingabefeld**: Modell, **Thinking Effort als Schieberegler**, **Context Window als Umschalter** – nur was das Modell kann (E-111) |

## Chat

### Runde und Prozess (E-107)

Jede Nachricht von David beginnt eine **Runde**. Darin:

1. Davids Nachricht rechts als Blase (mit „per Sprache“, wenn sie vom Sprachassistenten kam).
2. **Prozess** – eine leise, kleine Zeile. Solange der Agent arbeitet, steht dort nur die
   **aktuelle Aktion** mit Kreisel und Schimmer, in dieser Rangfolge: offene Freigabe/Rückfrage
   („Wartet auf deine Freigabe …“), eingereiht, laufendes Tool, laufende Aufträge, Workflow, Denken,
   Schreiben, Absicht laut Copilot, sonst „Arbeitet“. Ist die Runde fertig, steht dort eine
   Zusammenfassung („Gedacht · 5 Tools · 4 Freigaben · 6 s“).
   Ein Klick klappt den **Verlauf** auf: Gedanken, Tool-Aufrufe (aufklappbar mit Argumenten und
   Ergebnis), entschiedene Freigaben und Rückfragen, Zwischentexte, Hinweise, Aufträge (Ablauf-Baum),
   Workflow-Karten – in der Reihenfolge, in der sie passiert sind. Alles klein und grau: Das ist der
   Weg, nicht das Ergebnis.
3. Was auf David wartet: die **Freigabe-Karte** (Freigeben, Verwerfen, Änderungswunsch) bzw. der
   **Fragedialog**.
4. Die **Antwort** des Agenten (sein letzter Text der Runde), groß und hell, als Markdown.
5. **Code-Änderungen** (siehe unten).
6. Fußzeile: Kopieren, Agent · Modell, Verbrauch.

Die Runden bildet [oberflaeche/komponenten/chat/runden.ts](../oberflaeche/komponenten/chat/runden.ts)
aus den gespeicherten Ereignissen. Tool-Aufrufe, die zu einer Freigabe gehören, erscheinen nur einmal
als Freigabe; `rueckfrage_stellen` und `agent_beauftragen` haben eine eigene Darstellung.

**Denken**: Liefert Copilot den Gedankengang (`assistant.reasoning_delta` / `assistant.reasoning`),
steht er live in der Prozess-Zeile und danach als „Gedanke“ im Verlauf. Gespeichert wird nur der
fertige Gedanke; die Stücke und die Absicht (`assistant.intent`) sind nur live. Ob die Modelle am
Firmenrechner den Gedankengang liefern, ist offen – siehe Abnahme, Punkt 5.

### Code-Änderungen: Keep und Undo (E-108, E-109)

Unter der Antwort steht je **Objekt** eine Zeile: Name, Art („geändert“, „angelegt“,
„nicht gespeichert“) und **+/− Zeilen** vom ersten „vorher“ bis zum letzten „nachher“ der Runde.
Aufgeklappt: der Vergleich nebeneinander wie bisher.

| Knopf | Gespeicherte Änderung | Entwurf (nur im Arbeitsordner, nicht gespeichert) |
|---|---|---|
| **Keep** | aktivieren, als „behalten“ markieren | erst **speichern** (mit Syntaxprüfung), dann aktivieren |
| **Undo** | Änderungen in umgekehrter Reihenfolge zurücknehmen (alter Stand, aktiviert); in dieser Runde angelegt → Objekt löschen | Dateien wieder vom System holen |

Entwürfe erkennt die App ohne SAP: Sie vergleicht die Dateien im Arbeitsordner mit den Prüfsummen vom
Auschecken (`abap/.adt/<name>.json`). Sie stehen nur unter der letzten Runde. Solange der Agent
arbeitet, sind Keep und Undo gesperrt. Der Agent erfährt bei seiner nächsten Nachricht, was David
behalten oder zurückgenommen hat.

Code: [mcp/adt/behalten.ts](../mcp/adt/behalten.ts) (Tools `behalten`, `entwurf_vergleich`,
`entwurf_verwerfen`, nur mit `--app`), [mcp/adt/entwuerfe.ts](../mcp/adt/entwuerfe.ts),
[server/adt/aenderungen-dienst.ts](../server/adt/aenderungen-dienst.ts),
[oberflaeche/komponenten/chat/AenderungsListe.tsx](../oberflaeche/komponenten/chat/AenderungsListe.tsx).

### Fragedialog (E-110)

`rueckfrage_stellen` nimmt jetzt `fragen: [{ frage, optionen?, mehrfach? }]` (1–4 Fragen, je bis zu
6 Vorschläge). Der alte Aufruf mit nur `frage` geht weiter. Im Chat erscheint ein Dialog mit
anklickbaren Vorschlägen (eine Auswahl oder mehrere) und einem Feld für eine eigene Antwort. Die
Antwort geht als Text an den Agenten:

```
1. In welches Paket soll die neue Klasse?
→ $TMP (lokal, zum Ausprobieren)
2. Was soll die Klasse noch mitbringen?
→ Testklassen; Ausnahmeklasse
```

Frei ins Eingabefeld schreiben geht weiterhin; das gilt dann als Antwort.

### Eingabe und Modell (E-111)

Ein abgerundetes Feld, das mitwächst. Darunter in einer Zeile: Büroklammer, **Modell**,
**Thinking Effort** (Schieberegler über die Stufen, die das Modell kennt – ohne Stufen kein Regler),
**Context Window** (Umschalter Standard/lang, nur bei Modellen mit langem Kontext, sonst nur die
Größe als Hinweis), rechts Mikrofon und Senden bzw. Anhalten. Wie bisher gilt alles ab der nächsten
Nachricht (E-51). Seit E-115 übernimmt jeder neue Chat die zuletzt gewählte Einstellung; das Modell
des Agenten gilt hier nicht mehr (siehe „Nachgebessert“).

## Sprechen im Chat (E-112)

### Davids Frage: Was ist am besten?

Ein schnelles Modell und anspruchsvolle Arbeit vertragen sich nicht in einem Agenten. Deshalb hat
das Sprechen **zwei Schichten**:

```
David spricht ─▶ Sprachassistent (schnelles Modell, nur 4 Tools)
                   │  Plaudern, Rückfragen, Stand vorlesen: selbst, in einem Satz
                   │  Arbeit: an_agent_geben ─▶ Agent des Chats (gründliches Modell, alle Tools)
                   │                                 │ kann Orchestrator sein (agent_beauftragen)
                   ◀── Meldung der App ──────────────┘ fertig / wartet auf Freigabe / abgebrochen
David hört ◀──── Sprachassistent sagt es kurz an
```

- Der **Sprachassistent** ist nur die Stimme und das Ohr: Er antwortet schnell, formuliert Davids
  Wunsch als vollständigen Auftrag und gibt ihn an den **Agenten des Chats** weiter. Ist das ein
  Orchestrator („Darf beauftragen“), verteilt der die Arbeit weiter – das Sprechen muss davon nichts
  wissen.
- Alles, was der Agent tut, steht **wie immer im Chat**: Prozess, Freigaben, Antwort, Code-Änderungen.
  Der Auftrag erscheint als Nachricht mit „per Sprache“.
- Wird der Agent fertig, wartet er auf eine Freigabe oder Rückfrage oder wird er abgebrochen, bekommt
  der Sprachassistent eine **Meldung der App** und sagt sie an – sobald gerade niemand spricht.
- Freigeben, Verwerfen und Antworten darf er **nur auf Davids ausdrückliches Wort** (V-45). Es geht
  über dieselben Wege wie die Knöpfe im Chat.

### Werkzeuge des Sprachassistenten

| Tool | Was |
|---|---|
| `an_agent_geben` | Auftrag als Nachricht in den Chat (kehrt sofort zurück) |
| `stand_abfragen` | Status des Agenten, offene Freigaben/Rückfragen mit Nummer, letzte Antwort |
| `entscheiden` | Freigabe/Rückfrage Nr. … freigeben, verwerfen oder beantworten |
| `agenten_auflisten` | Agenten, die den Chat bearbeiten können, mit erstem Satz ihres Auftrags; der zuständige ist markiert (E-116) |
| `agent_wechseln` | Agent des Chats wechseln – wie die Auswahl im Chat, gilt ab der nächsten Aufgabe (E-116) |
| `agent_anhalten` | den Agenten des Chats anhalten |

Die Sitzung bekommt **nur** diese Tools (`availableTools`), keinen MCP-Server. Ihr Auftrag ist der
Persönlichkeitstext des Sprachassistenten plus feste Regeln fürs Weitergeben
([server/sprache/sprach-agent.ts](../server/sprache/sprach-agent.ts), `chatRegeln`). Die erste
Äußerung bekommt den Stand des Chats vorangestellt, damit er weiß, worum es geht. All das ist sichtbar
(E-114, Abschnitt „Nichts versteckt“).

### Bedienung

Mikrofon unter dem Eingabefeld → über dem Feld erscheint ein schmales **Sprach-Panel**: Kugel
(pulsiert beim Zuhören mit dem Pegel), Zustand und Modell und das **ganze Gespräch**: Sätze, jeder
Werkzeug-Aufruf und jede Meldung der App, aufklappbar mit vollem Text. Knöpfe: Stumm, Unterbrechen, Einstellungen (Modell des
Sprachassistenten, Tempo, Unterbrechen durch Sprechen), Beenden. Fehlen die Modelle für Erkennung und
Stimme, zeigt das Panel den Download wie früher die Seite „Sprechen“.
Ein Gespräch gehört zu **genau einem Chat**: Chat wechseln oder Panel schließen beendet es.

Code: [server/sprache/sprach-werkzeuge.ts](../server/sprache/sprach-werkzeuge.ts),
[server/sprache/sprach-dienst.ts](../server/sprache/sprach-dienst.ts) (Meldungen),
[server/sprache/gespraech.ts](../server/sprache/gespraech.ts) (`meldeApp`),
[oberflaeche/komponenten/chat/SprachPanel.tsx](../oberflaeche/komponenten/chat/SprachPanel.tsx).

## Nichts versteckt (E-114)

Davids Vorgabe: **keine versteckten Funktionen – alles soll sichtbar sein.** Was die App von sich aus
tut oder dem Modell mitschickt, steht deshalb in der Oberfläche:

| Was die App tut | Wo man es sieht |
|---|---|
| Sprachassistent ruft ein Werkzeug auf | Zeile im Sprach-Panel („Gibt an den Agenten: …“, „Fragt den Stand ab“, …), Kreisel solange er läuft, aufklappbar mit Argumenten und Ergebnis |
| Meldung der App an den Sprachassistenten (fertig, wartet, abgebrochen) | Zeile „Meldung der App: …“ im Panel, aufklappbar mit dem vollen Text, den das Modell bekommt |
| Stand des Chats vor der ersten Äußerung | Zeile „Stand des Chats mitgeschickt“ im Panel, aufklappbar |
| Modell des Sprachassistenten automatisch gewählt (schnellstes) | Hinweis im Panel beim Start |
| Feste Werkzeuge, Regeln, Text der ersten Äußerung und Meldungen des Sprachassistenten | Agenten-Seite → Sprachassistent → **„Fest eingebaut“** (Werkzeuge mit Beschreibung und Argumenten, wie das Modell sie bekommt). MCP-Server, Skills, Workflows, „Darf beauftragen“ und Tool-Regeln sind dort ausgeblendet – er bekommt sie nicht |
| Hinweis der App vor Davids Nachricht (z. B. nach Undo) oder Übergabenotiz nach verlorener Sitzung | Unter Davids Nachricht im Chat: „Die App hat dem Agenten dazu mitgeschickt: …“, aufklappbar mit dem genauen Text |

Technisch: neue Ereignisse `mitgeschickt` (Chat), `werkzeug`, `mitgeschickt`, `app_meldung` mit
`details` (Sprache); `GET /api/sprache/agent` liefert das fest Eingebaute
([SprachDienst.agentInfo](../server/sprache/sprach-dienst.ts)), angezeigt von
[SprachAgentFest.tsx](../oberflaeche/komponenten/SprachAgentFest.tsx). Die Werkzeug-Liste kommt aus
derselben Funktion, die die Sitzung baut – sie kann nicht von der Wirklichkeit abweichen.

## Nachgebessert (2026-12-08, E-115, E-116)

### Welches Modell wann gilt (E-115)

| Wer schickt die Arbeit? | Modell |
|---|---|
| David tippt im Chat | Wahl unter dem Eingabefeld |
| Sprachassistent (`an_agent_geben`) | Modell des Agenten |
| Orchestrator (`agent_beauftragen`, im Chat oder Workflow) | Modell des beauftragten Agenten |
| Workflow (Agent-/Orchestrator-Baustein) | Modell des Agenten |

- Die Wahl im Chat (Modell, Thinking Effort, Context Window) merkt sich die App
  (`app_einstellungen`, Schlüssel `chat_modellwahl`); jeder neue Chat startet damit. Hat David noch
  nie gewählt, gilt die Einstellung des Standard-Agenten. Steht das Modell nicht mehr zur Wahl,
  startet der neue Chat mit „Automatisch“.
- „Automatisch“ in der Leiste heißt jetzt: Copilot wählt (früher: Modell des Agenten).
- Auf der Agenten-Seite heißt das Feld „Modell bei Aufträgen“. Beim Sprachassistenten ist es weiter
  sein eigenes Modell im Gespräch.
- Wechselt das Modell zwischen zwei Nachrichten eines Chats (getippt ↔ per Sprache), setzt die App
  dieselbe Sitzung mit dem anderen Modell fort; der Verlauf bleibt.
- Sichtbar (E-114): Arbeitet ein Agent mit seinem eigenen Modell, steht unter der Antwort „Modell des
  Agenten“ (Tooltip erklärt warum), daneben wie immer das Modell, das Copilot gemeldet hat.
- Code: [server/chat/modell-regel.ts](../server/chat/modell-regel.ts); die Quelle einer Nachricht
  steht in der Warteschlange (Spalte `quelle`).

### Sprachassistent wechselt den Agenten (E-116)

Hat er den falschen Agenten (oder sagt David „nimm den Doku-Agenten“), listet er mit
`agenten_auflisten` die Agenten auf und wechselt mit `agent_wechseln` – derselbe Weg wie die
Agenten-Auswahl im Chat. Danach gibt er die Arbeit wie gewohnt mit `an_agent_geben` weiter. Seine
Regeln nennen ab der nächsten Äußerung den neuen Agenten. Nicht ungefragt, nie zu sich selbst.

### Erster ADT-Aufruf scheiterte

Siehe [09-phase-3](09-phase-3.md), „Befunde vom Firmenrechner“ (2026-12-08).

## Aufbau der Oberfläche (neu und geändert)

| Datei | Aufgabe |
|---|---|
| [stil.css](../oberflaeche/stil.css) | dunkles Design, alle Farben als Variablen oben |
| [Anwendung.tsx](../oberflaeche/Anwendung.tsx) | hält jetzt auch die Liste der Chats, „Neuer Chat“ und Löschen |
| [komponenten/Navigation.tsx](../oberflaeche/komponenten/Navigation.tsx) | Seitenleiste mit Seiten und Chats |
| [komponenten/Zeichen.tsx](../oberflaeche/komponenten/Zeichen.tsx) | Symbole als SVG, ohne Paket |
| [seiten/ChatSeite.tsx](../oberflaeche/seiten/ChatSeite.tsx) | Kopf (Titel, Verbrauch, Agent), Verlauf, Eingabe, Sprach-Panel |
| [komponenten/Verlauf.tsx](../oberflaeche/komponenten/Verlauf.tsx) | Runden anzeigen |
| [komponenten/chat/](../oberflaeche/komponenten/chat/) | `runden.ts`, `ProzessAnzeige`, `FrageDialog`, `AenderungsListe`, `ModellLeiste`, `SprachPanel`, `SprachModelle` |
| [komponenten/Eingabefeld.tsx](../oberflaeche/komponenten/Eingabefeld.tsx) | Eingabe mit Leiste |

Entfernt: `seiten/SprechenSeite.tsx`, `komponenten/ChatListe.tsx`, `komponenten/AenderungsKarte.tsx`,
`komponenten/ToolAufruf.tsx`. Die Workflow-Fläche (React Flow) bekommt die dunklen Farben über
CSS-Variablen (`@xyflow/react` 13 kennt kein `colorMode`).

## Getestet hier

- `npm run typpruefung`, `npm test` (136 Tests; seit E-115/E-116 auch: Modell je Quelle der Nachricht,
  Vorgabe für neue Chats, Agent wechseln per Sprache, Wiederholen im ADT-MCP; seit E-114 auch: Werkzeug- und Mitgeschickt-Ereignisse,
  fest Eingebautes des Sprachassistenten, Hinweis unter der Nachricht; neu: Keep/Entwurf im ADT-MCP, Fragedialog,
  Denken/Absicht aus Copilot-Ereignissen, Meldungen im Gespräch, Werkzeuge des Sprachassistenten).
- Eine Kopie der App mit eigenen Daten in der Simulation, in Chrome durchgeklickt: Entwickeln mit vier
  Freigaben → Antwort, Prozess aufgeklappt, Vergleich, Undo; Entwurf → Keep (gespeichert, aktiviert,
  „behalten“); Rückfrage mit zwei Fragen und Mehrfachauswahl; Modell mit Denkstufen und langem
  Kontext; Sprach-Panel mit simuliertem Mikrofon; alle übrigen Seiten im dunklen Design.
- **Nicht** getestet: echtes Copilot (E-40), ein echtes Gespräch mit Weitergeben (die Simulation
  spielt es nur nach), echtes SAP.

## Abnahme am Firmenrechner

1. `npm install` (keine neuen Pakete), `npm start`, Edge öffnen. Ist alles dunkel, Seitenleiste mit
   Chats links? Foto.
2. Neuer Chat, eine Aufgabe mit ADT (z. B. eine Methode ergänzen). Während er arbeitet: Steht unter
   deiner Nachricht nur **eine** leise Zeile mit der aktuellen Aktion? Freigabe-Karte darunter?
3. Nach der Antwort: Prozess-Zeile mit Zusammenfassung, Antwort groß, darunter das Objekt mit +/−.
   Prozess aufklappen: alles in der richtigen Reihenfolge?
4. **Keep** bei einer gespeicherten Änderung (aktiviert?), **Undo** bei einer anderen (alter Stand
   im SAP?). Einen Agenten nur ändern lassen ohne zu speichern („nicht speichern“ sagen) → Zeile
   „nicht gespeichert“ → **Keep** speichert und aktiviert? Foto aus SE80/ADT.
5. Modell mit Thinking Effort wählen und eine knifflige Frage stellen: Erscheint „Denkt nach …“ mit
   Text und danach „Gedanke“ im Verlauf? (Hängt davon ab, ob Copilot den Gedankengang liefert –
   wenn nie, bitte melden.)
6. Modell-Leiste: Regler nur bei Modellen mit Denkstufen? Umschalter für das Context Window nur bei
   Modellen mit langem Kontext (z. B. 200k/1M)? Foto der Auswahl.
7. Rückfrage provozieren („Leg mir eine neue Klasse an, frag mich vorher nach dem Paket“): Kommt der
   **Fragedialog** mit Vorschlägen? Antwort geht durch?
8. **Mikrofon** im Chat: Panel erscheint, „Hört zu“. Sagen: „Wie ist der Stand?“ → kurze Antwort.
   Dann: „Lass den Agenten … machen“ → Erscheint die Nachricht „per Sprache“ im Chat und arbeitet der
   Agent? Sagt der Sprachassistent an, wenn eine Freigabe wartet und wenn der Agent fertig ist?
9. „Gib Nummer … frei“ sagen → wird freigegeben? Ohne ausdrückliches Wort darf er das nicht.
10. Chat wechseln, während das Panel offen ist → Gespräch beendet, Mikrofon aus?
11. **Nichts versteckt (E-114)**: Im Sprach-Panel erscheint jeder Werkzeug-Aufruf als Zeile –
    aufklappen zeigt Argumente und Ergebnis? Meldungen der App aufklappbar? Agenten-Seite →
    Sprachassistent: „Fest eingebaut“ mit sechs Werkzeugen und den Regeln, keine MCP-Häkchen? Nach
    einem Undo die nächste Nachricht schicken: steht darunter „Die App hat dem Agenten dazu
    mitgeschickt“?
12. Übrige Seiten (Workflows samt Builder und Lauf-Ansicht, Postfach, Agenten, MCP-Server, Verbrauch,
    Einrichtung) – alles lesbar? Fotos von allem, was komisch aussieht.
13. **Modell (E-115)**: Im Chat ein Modell mit Thinking Effort wählen, dann „Neuer Chat“ → steht
    dieselbe Einstellung schon da? App neu starten, neuer Chat → immer noch?
14. Einem Agenten auf der Agenten-Seite ein anderes „Modell bei Aufträgen“ geben. Im Chat per
    **Sprache** eine Aufgabe weitergeben → unter der Antwort „Modell des Agenten“ und dessen Modell?
    Danach tippen → wieder das Modell des Chats? Foto.
15. **Agent wechseln per Sprache (E-116)**: „Welche Agenten gibt es?“ → zählt er sie auf? „Nimm den
    …-Agenten“ → oben im Chat wechselt der Agent, und die nächste Aufgabe macht der neue?
16. **Erster ADT-Aufruf**: App neu starten, neuer Chat, gleich eine ADT-Aufgabe → klappt der erste
    Aufruf ohne „nicht erreichbar“? (Wenn doch: Foto der Meldung, sie nennt jetzt den Grund.)
