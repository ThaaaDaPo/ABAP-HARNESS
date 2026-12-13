# 05 – Offene Fragen

Beantwortete Fragen wandern als Entscheidung nach [06-entscheidungen](06-entscheidungen.md).
Runden 1–3 und die Freigabe sind erledigt (E-06 bis E-39).

## An David

- **L2 – Modelle**: Welche Modelle hat Schritt C2 auf dem Firmenrechner gelistet
  (`bericht\bericht.txt`)? Eilt nicht.

- **L3 – Ordner der Instructions/Skills**: Wo liegen die vorhandenen `*.instructions.md` und
  Skill-Ordner auf dem Firmenrechner? Der Ordner wird in `einstellungen.json` eingetragen, die
  Antwort eilt also nicht.

- **M2 – SAP-Adresse für die SSO-Anmeldung**: Welche Adresse öffnet Edge am besten – die des
  SAP-MCP-Proxys (wie im Prüfpaket) oder direkt `https://<host>:<port>/sap/bc/adt/`? Klärt sich
  bei der Abnahme (09-phase-3.md, Punkt 3).

- **N1 – Downloads am Firmenrechner** (Sprechen, E-77): Kommt die App an GitHub heran
  (`github.com/k2-fsa/sherpa-onnx/releases`)? Falls nicht: Welcher Weg für rund 530 MB Modelle –
  zweites ZIP, Netzlaufwerk, Proxy-Einstellung? Klärt sich bei der Abnahme (11-sprechen.md, Punkt 2–4).

- **W1 – Workflows**: Passen die Vorschläge V-18, V-19 und V-26 bis V-37 (06-entscheidungen) –
  vor allem: alle Daten davor automatisch an jeden Agenten (V-26), Fehler einzelner Elemente im
  Stapel-Ergebnis statt Abbruch (V-27), Standard 12 Aufträge je Orchestrator (V-29), was im
  Probelauf als „lesend“ gilt (V-33), Wiederholen in neuen Sitzungen (V-35), Baustein anhalten =
  Lauf „fehlgeschlagen“ und fortsetzbar statt endgültig abgebrochen (V-37)? Klärt sich mit der
  Abnahme (12-workflow-builder.md).
- **W2 – Beispiel-Agenten**: Sollen die Beispiel-Workflows ihre Agenten (Projektmanager, Coding-,
  Review-, Doku-, GPT-, Claude-Agent und die Orchestrator-Agenten `jira-orchestrator`,
  `diskussionsleitung`) beim ersten Start selbst anlegen, oder legst du sie an (E-62)?
- **W3 – Orchestrator im Chat bremsen**: Reicht die Höchstzahl der Aufträge je Nachricht (so gebaut,
  V-32), oder soll es für Orchestratoren im Chat zusätzlich ein Credit-Limit je Nachricht geben? Seit
  E-117 (Verschachteln) wichtiger: Jede Ebene hat ihre eigene Höchstzahl (zwei Ebenen mit je 12 = bis zu
  144 Aufträge). Reicht das, oder soll die Höchstzahl für den ganzen Baum unter einer Nachricht gelten?
- **N4 – Sprachassistent wie jeder Agent (E-118)**: „Darf beauftragen“ hat er jetzt. Soll er auch
  MCP-Server, Skills und Workflows bekommen? Dann bräuchten seine eigenen Tool-Aufrufe Freigaben im Chat,
  während das Gespräch läuft, und er würde langsamer antworten (größerer Auftrag, mehr Tools).

- **W4 – Vorschläge V-38 bis V-44** (Lücken geschlossen, 06-entscheidungen): Arbeitsordner je Aufgabe,
  lesbare Argumente im Postfach, Übergabenotiz, Grenzen für Anhänge, Hintergrund-
  Anmeldung mit eigenem Edge-Profil, Kopfzeilen von HTTP-Servern im Klartext in der Datenbank. Klärt
  sich mit der Abnahme ([13-luecken-geschlossen](13-luecken-geschlossen.md)).

- **N3 – Neue Oberfläche** (E-107 bis E-113): Vorschläge V-45 bis V-52 bestätigen oder ändern –
  vor allem, ob der Sprachassistent auf Davids ausdrückliches Wort freigeben darf (V-45). Dazu am
  Firmenrechner: Liefert Copilot den Gedankengang der Modelle (V-51)? Klärt sich mit der Abnahme
  ([14-oberflaeche-neu](14-oberflaeche-neu.md)). (N2, Voice Agent im Chat, ist mit E-112 entschieden.)

- **P1 – Projekte, Vorschläge V-58 bis V-63** (06-entscheidungen) bestätigen oder ändern (V-61 ist
  entfallen). Klärt sich mit der Abnahme ([15-projekte](15-projekte.md)). Die beiden Fragen dazu sind
  beantwortet: Keep trägt selbst ein (E-130), Links sind ausgebaut (E-131).

- **G1 – Geplante Aufgaben, Vorschläge V-64 bis V-75** (06-entscheidungen) bestätigen oder ändern – vor
  allem: Ein noch laufender oder wartender Lauf lässt den nächsten Start ausfallen (V-67), „einmalig“
  pausiert nach dem Lauf (V-68), Orchestratoren dürfen im Lauf beauftragen (V-72). Klärt sich mit der
  Abnahme ([16-geplante-aufgaben](16-geplante-aufgaben.md)).

- **A1 – Agenten als Dateien, Vorschläge V-90 bis V-98** (06-entscheidungen) bestätigen oder ändern. Dazu am
  Firmenrechner: Liest Copilot in Eclipse eine hier exportierte `.agent.md` (unter `.github/agents/` im
  Projekt)? Erkennt es `model:` mit der Modell-ID, oder braucht es den Anzeigenamen (V-92)? Stören die
  zusätzlichen Schlüssel dieser App? Klärt sich mit der Abnahme ([18-agenten-als-dateien](18-agenten-als-dateien.md)).

## Zurückgestellt

- Transporte und Arbeiten außerhalb `$TMP`: nach Abstimmung im Unternehmen (E-13, E-28); vorerst
  alles in `$TMP` (E-95).
- Teams-Benachrichtigung (E-21). Die Benachrichtigungen im Browser bleiben, wie sie sind (E-101).
- **Limit je Chat-Nachricht**: Für Workflow-Läufe gibt es seit E-69 ein Limit (500 AI-Credits).
  Für Chats weiter keins (E-60). Offen bleibt, ob die AI-Credits der App die Einheit der
  GitHub-Abrechnung sind – Vergleich am Firmenrechner.
- **Monatsbudget**: nur anzeigen oder ab einer Grenze sperren – beim Ausarbeiten der Feinheiten fragen.
- **Einstellungen in der App bearbeiten** (Modus, Workspace, Ordner): fragen, wenn David die
  Einrichtungsseite gesehen hat – sie steht seit Schritt 4 (nur prüfen und anzeigen), die Frage
  ist Teil der Abnahme von Schritt 4 (08-phase-1.md, Punkt E).

## Technik – Stand Phase 0

| Nr. | Frage | Privatrechner | Firmenrechner |
|---|---|---|---|
| T0 | Umgebung (Node ≥ 22.15, Windows) | – | bestätigt |
| T1 | Copilot SDK: Tools, MCP, Abfangen, Dateigrenze, Fortsetzen | bestätigt | bestätigt (nach `/login` in der Copilot-Kommandozeile) |
| T2 | ADT mit Browser-Cookie | nicht prüfbar | bestätigt |
| T3 | Syntaxprüfung mit ungespeichertem Quelltext | nicht prüfbar | bestätigt |
| T4 | Anlegen/Speichern/Aktivieren/Unit-Test/Löschen in `$TMP` | nicht prüfbar | bestätigt |
| T5 | Abhängigkeiten über Nexus | – | bestätigt |

## Befunde vom Firmenrechner

- 2026-11-13: Node v22.16.0, npm 10.9.2. `npm install` über Nexus erfolgreich (61 Pakete), T5
  damit bestätigt. Warnung: `@effect/platform-node` 4.1.4 und `undici` 8.12.4 (Unterpakete von
  `abap-adt-api`) verlangen Node ≥ 22.19. Ob der SAP-Teil mit 22.16 trotzdem läuft, zeigt
  `pruefen:sap`; sonst Node auf ≥ 22.19 anheben oder ADT-Zugriff ohne diese Bibliothek bauen.

- 2026-11-13, Läufe des Prüfpakets (Angaben von David):
  - **Umgebung U1–U7: alle OK.**
  - **SAP S1–S10: alle OK**, mit Node 22.16 trotz der Warnung. Damit bestätigt: ADT-Anmeldung
    mit Browser-Cookie (T2), Syntaxprüfung mit ungespeichertem Quelltext (T3), Anlegen,
    Speichern, Aktivieren, ABAP Unit und Löschen in `$TMP` (T4). Als URL diente die des
    SAP-MCP-Proxys; ADT liegt auf demselben Host, eine zweite URL ist nicht nötig.
  - Beim Cookie-Holen musste David in Edge ein **Zertifikat anklicken**. Für unbeaufsichtigte
    Läufe relevant: Cookie so lange wie möglich wiederverwenden; ist es abgelaufen, pausiert
    der Lauf mit Hinweis in der App (V-16). Ob eine Edge-Richtlinie die Auswahl automatisieren
    kann, ist offen.
  - **Copilot C1: FEHLER „nicht angemeldet"**, C2–C8 ausgelassen. Das SDK findet auf dem
    Firmenrechner keine Anmeldung, obwohl `npx @github/copilot` dort funktioniert. Ursache
    offen (genauer Meldungstext fehlt noch).
  - Später am selben Tag: **Copilot-Prüfung erfolgreich** (Angabe von David, ohne Einzelzeilen).
    Vorausgegangen war die Empfehlung, sich in `npx @github/copilot` per `/login` anzumelden.
    Für die Plattform heißt das: Die Einrichtung muss diesen Anmeldeschritt prüfen und
    verständlich darauf hinweisen. Noch unbekannt: welche Modelle C2 gelistet hat.
  - **Phase 0 ist damit abgeschlossen: T0 bis T5 auf dem Firmenrechner bestätigt.**

## Hinweise für die Umsetzung

- Prompts und Tool-Beschreibungen können hier nicht gegen die Firmen-Modelle erprobt werden; das
  Feintuning passiert auf dem Firmenrechner und muss in der App ohne Code-Änderung möglich sein.
- Modelle reagieren auf Wörter wie „geheim" in Tool-Beschreibungen mit Verweigerung – in Phase 0
  beobachtet. Tool-Beschreibungen sachlich halten.
