# 06 – Entscheidungslog

## Entschieden

| Nr. | Datum | Entscheidung | Grund / Quelle |
|---|---|---|---|
| E-01 | 2026-11-13 | Stack: Node.js, TypeScript, React | Vorgabe David |
| E-02 | 2026-11-13 | Agenten laufen über das GitHub Copilot SDK | Vorgabe David, Lizenz vorhanden |
| E-03 | 2026-11-13 | Erst planen, noch kein Code | Vorgabe David |
| E-04 | 2026-11-13 | Bestehender SAP-MCP bleibt für lesende Zugriffe; Entwickeln läuft über ADT-Werkzeuge | Vorgabe David |
| E-05 | 2026-11-13 | Freigaben blockieren nicht, sondern laufen über ein Postfach | Vorgabe David |
| E-06 | 2026-11-13 | Pilot: ein Nutzer (David), keine Anmeldung/Rollen in der App | Antwort A1 |
| E-07 | 2026-11-13 | Betrieb lokal auf Davids Firmenrechner; läuft nur, wenn der Rechner an ist | Antwort A2 |
| E-08 | 2026-11-13 | Copilot Business, 10.000 Credits (100 €); automatisierter Betrieb ist abgestimmt | Antwort A3 |
| E-09 | 2026-11-13 | Dateizugriff der Agenten ist auf den Bereich beschränkt, in dem der Agenten-Workspace liegt | Antwort A4 |
| E-10 | 2026-11-13 | System: S/4HANA on-prem; Agenten arbeiten unter Davids SAP-Benutzer; Anmeldung per SSO | Antworten B1–B3 |
| E-11 | 2026-11-13 | Erste Objekttypen: Klassen, Interfaces, Reports, Funktionsbausteine | Antwort B5 |
| E-12 | 2026-11-13 | Der Agent darf selbst aktivieren | Antwort B6 |
| E-13 | 2026-11-13 | Vorerst nur lokale Objekte (lokales Paket) auf dem Entwicklungssystem, keine Transporte, keine Sandbox | Antworten B7, B8 |
| E-14 | 2026-11-13 | Der Agent schreibt und startet ABAP-Unit-Tests | Antwort B9 |
| E-15 | 2026-11-13 | Gebaut wird auf dem Privatrechner (ohne SAP/Jira/Confluence), Übertragung als ZIP auf den Firmenrechner. Deshalb möglichst vollständig bauen, nicht nur einen Teil | Antwort C1 |
| E-16 | 2026-11-13 | Drei Wege, Arbeit zu starten: Chat (sofort), zeitgesteuert, gespeicherte Workflows (z. B. „Jira-Tickets ansehen und umsetzen") | Antwort C2 |
| E-17 | 2026-11-13 | „Überblick" = Orchestrator, der Aufgaben verteilt; Ausgestaltung liegt bei Claude | Antwort C3 |
| E-18 | 2026-11-13 | Bestehende Instructions und Skills werden weiterverwendet | Antwort C4 |
| E-19 | 2026-11-13 | Parallele Läufe sind erwünscht, aber nicht für die erste Version nötig | Antwort C5 |
| E-20 | 2026-11-13 | Confluence-Seiten anlegen ist freigabepflichtig. Lokale Programmänderungen sind ohne Rückfrage erlaubt, erzeugen aber einen Postfach-Eintrag mit Vorher/Nachher | Antwort D1 |
| E-21 | 2026-11-13 | Benachrichtigung nur in der App; Teams evtl. später | Antwort D2 |
| E-22 | 2026-11-13 | Auf jeden Postfach-Eintrag kann David mit einer Anweisung antworten („ändere das so …"). Der Agent schließt das Thema nach dem Ablegen ab und arbeitet weiter, hat bei einer Antwort aber wieder den vollen Kontext | Antwort D3 |
| E-23 | 2026-11-13 | Auf dem Firmenrechner läuft `npm install` über das Firmen-Nexus; das Projekt darf keine feste Registry voraussetzen | Antwort F1 |
| E-24 | 2026-11-13 | Copilot ist auf dem Privatrechner **nicht** nutzbar → auch die Agenten-Laufzeit kann hier nicht echt getestet werden | Antwort F2 |
| E-25 | 2026-11-13 | Rückweg vom Firmenrechner: Handyfotos vom Bildschirm → Diagnoseausgaben müssen kurz und fotografierbar sein | Antwort F3 |
| E-26 | 2026-11-13 | Der bestehende Node-Proxy meldet sich mit einem Cookie aus dem Browser an; der ADT-MCP nimmt denselben Weg | Antwort G1 |
| E-27 | 2026-11-13 | SICF-Dienst ist Eigenentwicklung und erweiterbar; trotzdem ist ADT der Hauptweg fürs Entwickeln (Aktivieren, Unit-Tests usw.), SICF nur Lückenfüller | Antwort G2 |
| E-28 | 2026-11-13 | Schreiben/Ändern nur in `$TMP`, lesen überall. Erweiterung auf andere Pakete später nach Abstimmung → erlaubte Pakete sind Konfiguration | Antwort G3 |
| E-29 | 2026-11-13 | Dateizugriff nur in einem von David angelegten Workspace-Ordner | Antwort H1 |
| E-30 | 2026-11-13 | Instructions/Skills liegen in einem Ordner; die App soll sie anzeigen, anlegen, bearbeiten und Agenten zuordnen können | Antwort H2 |
| E-31 | 2026-11-13 | Änderungsmeldungen im Postfach bekommen „Rückgängig" | Antwort H4 |
| E-32 | 2026-11-13 | Firmenrechner: Windows, Node vermutlich ≥ 22 (genaue Version prüft das Prüfpaket). Gebaut wird auf macOS → Code muss auf beiden laufen | Antwort I1 |
| E-33 | 2026-11-13 | Das Cookie holt sich der Proxy automatisch, ohne Zutun. Wie genau, ist noch unbekannt | Antwort I2 |
| E-34 | 2026-11-13 | Verfügbare Modelle: GPT und Gemini (kein Claude). Modell je Agent wählbar, Liste wird zur Laufzeit vom SDK gelesen, nicht fest eingebaut. **Geändert durch E-115**: Das Modell des Agenten gilt nur bei Aufträgen | Antwort I3 |
| E-35 | 2026-11-13 | Quelltext und Ticketinhalte dürfen ans Modell (ist heute schon so) | Antwort I4 |
| E-36 | 2026-11-13 | Diagnosebericht zusätzlich als QR-Code | Antwort I5 |
| E-37 | 2026-11-13 | Planung freigegeben; Vorschläge V-01 bis V-17 gelten als bestätigt. Start mit Phase 0 (Prüfpaket) | Antwort J1 |
| E-38 | 2026-11-13 | Cookie-Mechanismus des Proxys: `playwright-core` startet das installierte Edge sichtbar, ruft die SAP-URL auf, wartet bis 60 s auf `MYSAPSSO2` oder `SAP_SESSIONID_B1E_010` und gibt alle Cookies als Zeile zurück. System-ID B1E, Mandant 010. Wird so übernommen | Foto `get-cookie.js` |
| E-39 | 2026-11-13 | ADT-Zugriff über die Bibliothek `abap-adt-api` 10.0.0; sie hat eine eingebaute Cookie-Sitzung (`createCookieSessionOptions`) mit automatischer Erneuerung, passend zu E-38 | Recherche Claude |
| E-40 | 2026-11-13 | Davids privater GitHub-Login wird **nicht** für Copilot-Tests genutzt. Auf dem Privatrechner wird nur gegen die simulierte Laufzeit getestet; echtes Copilot läuft ausschließlich auf dem Firmenrechner | Antwort K1 |
| E-41 | 2026-11-13 | Code-Vorgaben: sauber nach Themen-Ordnern gegliedert (z. B. `mcp/` mit Unterordner je Server), Datei- und Ordnernamen möglichst deutsch, lesbar und nicht zu kompliziert | Vorgabe David |
| E-42 | 2026-11-13 | Technischer Aufbau Phase 1: ein `package.json` für alles (ein `npm install`); Server-TypeScript läuft ohne Bau-Schritt direkt in Node (Typen werden entfernt); Oberfläche wird von Vite im Server ausgeliefert (ein Startbefehl); Express für HTTP; Live-Anzeige über Server-Sent Events; Server nur an 127.0.0.1 | Claude, im Sinne von E-41 |
| E-43 | 2026-11-24 | Postfach zeigt zunächst alle Einträge (offene zuerst); die Darstellung je Typ (Confluence-Vorschau, Jira-Statuswechsel) kommt später | Antwort Schritt 3, Punkt 1 |
| E-44 | 2026-11-24 | **Freigabe zum Abschluss**: Die Aufgabe ist fertig und wartet auf die finale Freigabe (z. B. Confluence-Seite anlegen). *Freigeben* führt den Aufruf ohne KI aus, die Aufgabe ist erledigt (spart Tokens). *Verwerfen* schließt die Aufgabe als abgebrochen, ohne KI. *Änderungen anfordern* setzt den Agenten mit dem Kontext der Aufgabe fort | Antwort Schritt 3, Punkt 2a |
| E-45 | 2026-11-24 | **Freigabe zum Weitermachen**: Braucht der Agent das Ergebnis, pausiert er die Aufgabe und kann eine andere übernehmen. Nach der Freigabe wird die Aufgabe in eine Warteschlange gestellt und fortgesetzt, sobald der Agent frei ist – ohne Kontextverlust | Antwort Schritt 3, Punkt 2b |
| E-46 | 2026-11-24 | Wiederaufnahme nach Postfach-Aktionen setzt die Sitzung des Chats fort (Kontext bleibt erhalten) | Antwort Schritt 3, Punkt 3 |
| E-47 | 2026-11-24 | Rückfragen des Agenten landen im Postfach. Nur bei wirklich wichtigen Fragen, aber nicht so selten, dass das Ergebnis leidet | Antwort Schritt 3, Punkt 4 |
| E-48 | 2026-11-24 | Schritt 3 wird mit Simulation und Stellvertretern getestet, danach Transfer zur Abnahme | Antwort Schritt 3, Punkt 5 |
| E-49 | 2026-11-24 | Chats lassen sich löschen | Wunsch David vor dem Test von Schritt 3 |
| E-50 | 2026-11-24 | „Neuer Chat“ räumt Chats ohne Inhalt automatisch weg | Wunsch David vor dem Test von Schritt 3 |
| E-51 | 2026-11-24 | Modell je Chat wählbar, mit Thinking Effort und Context Window (ergänzt E-34: dort Modell je Agent). **Geändert durch E-115**: Im Chat gilt nur noch die Wahl des Chats | Wunsch David vor dem Test von Schritt 3 |
| E-52 | 2026-11-24 | Freigaben und Rückfragen aus einem Chat werden **im Chat** erledigt. Das Postfach ist für Workflows, die ohne David laufen (z. B. am nächsten Morgen nachsehen, weiterlaufen lassen, stoppen, Änderung freigeben) und kommt mit Phase 4 | Rückmeldung nach dem Test von Schritt 3 |
| E-53 | 2026-11-24 | Beim Context Window steht die Größe in Tokens dabei, nicht nur „Standard“/„Lang“ | Rückmeldung nach dem Test von Schritt 3 |
| E-54 | 2026-11-24 | **Im Chat wartet der Agent auf die Freigabe**: Ruft er ein Tool mit Regel *Freigabe* auf, erscheint sofort die Vorschlagskarte – kein fehlgeschlagener Aufruf, kein `auf_freigabe_warten`, kein Zwischentext. Bis David entscheidet, passiert in dem Chat nichts. *Freigeben*: das Tool läuft, der Agent macht mit dem Ergebnis weiter. *Verwerfen*: Lauf endet, Aufgabe abgebrochen. Eine Nachricht im Eingabefeld ist der Änderungswunsch. Rückfragen genauso: die Antwort im Eingabefeld geht direkt an den wartenden Agenten. Ersetzt für Chats E-44/E-45 (für Workflows gelten sie weiter) | Rückmeldung David nach dem Test |
| E-55 | 2026-11-24 | Änderungswunsch zu einem Vorschlag lässt sich wieder **direkt in der Vorschlagskarte** eingeben (wie vor dem Umbau); das normale Chat-Eingabefeld geht weiterhin | Antwort Plan Schritt 4, Frage 0 |
| E-56 | 2026-11-24 | Der Agent eines Chats ist **im laufenden Chat wechselbar** | Antwort Plan Schritt 4, Frage 1 |
| E-57 | 2026-11-24 | Agenten sollen **parallel** arbeiten, soweit technisch machbar (ändert E-19 und die Festlegung „ein Agent, eine Sache zur Zeit“ aus Schritt 3) | Antwort Plan Schritt 4, Frage 2 |
| E-58 | 2026-11-24 | Vorhandene Instructions sind `*.instructions.md`, Skills sind Ordner mit `SKILL.md` | Antwort Plan Schritt 4, Frage 3 |
| E-59 | 2026-11-24 | Markdown im Chat: Claude wählt die beste Lösung, sie muss in der Anwendung sicher sein (kein ungeprüftes HTML aus Modell, Tickets oder Quelltext) | Antwort Plan Schritt 4, Frage 6 |
| E-60 | 2026-11-24 | Limit je Lauf, Monatsbudget und das Bearbeiten der Einstellungen in der App kommen vorerst **nicht**; „das Ding soll erst mal laufen“. Die Verbrauchsanzeige bleibt in Schritt 4 | Antworten Plan Schritt 4, Fragen 4, 5, 7 |
| E-61 | 2026-11-25 | **Jeder Chat läuft für sich**: Chats arbeiten gleichzeitig, auch zwei Chats desselben Agenten. Innerhalb eines Chats geht es der Reihe nach. Konkretisiert E-57; die Festlegung „ein Agent, eine Sache zur Zeit“ aus Schritt 3 entfällt | Antwort David vor dem Bau von Schritt 4 |
| E-62 | 2026-11-25 | **Phase 2 (Doku-Agent) wird übersprungen.** Agenten, Instructions, Skills und das Feintuning richtet David selbst auf dem Firmenrechner ein | Vorgabe David |
| E-63 | 2026-11-25 | **ADT-MCP** als eigener Server unter `mcp/adt/`, in der App konfigurierbar (SAP-Adresse, Mandant, Pakete …). Anmeldung **ausschließlich per SSO** – keine Benutzer-/Passwort-Felder | Vorgabe David |
| E-64 | 2026-11-27 | **„Rückgängig“ wird jetzt gebaut** (M1, konkretisiert E-31): Knopf an der Änderung im Chat, ohne KI. Gespeicherte Änderung: alter Stand wird zurückgeschrieben **und aktiviert**. Neu angelegtes Objekt: **Löschen im SAP** wird angeboten (mit Sicherheitsabfrage, nur in freigegebenen Paketen). Wurde das Objekt seitdem erneut geändert (Agent oder Eclipse), wird **abgelehnt mit Hinweis** – erst die neuere Änderung zurücknehmen | Antwort David auf M1 und die Fragen zum Plan |
| E-65 | 2026-11-27 | **Vergleich vorher/nachher im Chat, nebeneinander**: links der alte Stand (gelöschte Zeilen rot), rechts der neue (hinzugefügte Zeilen grün). Nur beim Speichern ins SAP (`adt-speichern`), nicht bei Datei-Änderungen im Workspace | Wunsch und Antwort David |
| E-66 | 2026-11-27 | **Workflows** sind feste Abläufe aus Schritten (Tool ohne KI, KI-Schritt, Wenn, Für jedes, Variable setzen, anderer Workflow, Beenden), bearbeitet als **Schrittliste in der App**, gespeichert als **JSON-Datei** im Workflow-Ordner. Start per Checkbox: manuell, durch Agent, zeitgesteuert – mehrere gleichzeitig. Kein Skill dafür: Ein Skill ist nicht verlässlich genug | Antwort David, Frage 1, und sein Entwurf |
| E-67 | 2026-11-27 | **Entfallen 2026-12-03 (E-83)**: keine Tool-Schritte mehr. **Regel je Tool-Schritt** legt David im Workflow fest: erlauben, erlauben + melden, Freigabe nötig. Die Agenten-Regeln gelten für feste Schritte nicht; KI-Schritte behalten die Regeln ihres Agenten | Antwort David, Frage 2 |
| E-68 | 2026-11-27 | **Wo Freigaben eines Laufs erscheinen**: Hat ein Agent den Workflow im Chat gestartet, im Chat (auch für darin aufgerufene Workflows); sonst (manuell, Zeitplan) im Postfach | Antwort David, Frage 2 |
| E-69 | 2026-11-27 | **Credit-Limit je Lauf** (V-14), Startwert **500 AI-Credits**, je Workflow einstellbar. Wird es überschritten, bricht der Lauf ab | Antwort David, Frage 4 |
| E-70 | 2026-11-27 | **Verpasste Zeitpunkte werden verworfen**, nicht nachgeholt (Prototyp, Credits sparen) | Antwort David, Frage 5 |
| E-71 | 2026-11-27 | **Agent startet Workflow**: bekommt das Ergebnis (Standard: wartet bis zum Ende), kann den Stand abfragen (`workflow_stand`) und erfährt im Chat, wenn ein Lauf ohne Warten fertig ist. Nur Workflows mit „Start durch Agent“, die ihm auf der Agenten-Seite zugeordnet sind | Antwort David, Frage 3 |
| E-72 | 2026-11-27 | **Auch Workflows warten im Aufruf** auf Freigaben und Rückfragen (wie E-54 im Chat), egal ob David im Postfach oder im Chat entscheidet. Ersetzt für Workflows E-44/E-45 (Vorschlag ablegen und weiterarbeiten): Ein fester Ablauf kann ohne das Ergebnis nicht weiter. Nach einem Neustart sind wartende Läufe unterbrochen und lassen sich fortsetzen | Claude, folgt aus E-66 bis E-68 |
| E-73 | 2026-11-27 | **Voice Agent wird immer mitgeliefert** (Agent „Sprachassistent“, Kennung `sprache`, nicht löschbar). Vorerst **eigene Seite „Sprechen“**, nicht im Chat, und **nur reden** – keine Tools, keine MCP-Server. Ein- und Ausgabe Deutsch, soll sich wie ein Gespräch mit ChatGPT anfühlen. **Geändert durch E-112**: im Chat, gibt Arbeit an den Agenten weiter | Vorgabe David |
| E-74 | 2026-11-27 | Das Sprachmodell läuft **über das Copilot SDK**; Modell (und Thinking Effort) ist **wie bei den anderen Agenten wählbar**, damit David durchprobieren kann | Antwort David |
| E-75 | 2026-11-27 | **Erkennung und Stimme laufen vollständig lokal und kostenlos** über `sherpa-onnx-node` (fertig gebaut für Windows, keine Installation, wenig Rechenleistung). Stimme: Piper `de_DE-thorsten-medium`. Statt des vorgeschlagenen Pakets `pipertts`, weil das unter Windows ein separat installiertes espeak-ng braucht und onnxruntime-node (rund 300 MB) und pyodide mitzieht. David hat die Wahl Claude überlassen | Antwort David, Wahl Claude |
| E-76 | 2026-11-27 | Erkennung mit **Parakeet TDT 0.6B v3** (Deutsch, schnell auf der CPU, erfindet bei Geräuschen kaum Text). Sprechpausen mit Silero VAD | Wahl Claude („Hauptsache lokal und direkt im Projekt“) |
| E-77 | 2026-11-27 | Modelle werden **beim ersten Start geladen** (in `daten/modelle`). Scheitert der Download, zeigt die App, wie es von Hand geht; weitere Wege klären wir dann | Antwort David |
| E-78 | 2026-11-27 | Unterbrechen: neue Äußerung und Knopf brechen die Antwort ab. **Durch Sprechen unterbrechen** ist abschaltbar und steht standardmäßig aus (ohne Headset unterbricht sich die Stimme sonst selbst) | Claude, folgt aus E-73 |
| E-79 | 2026-12-01 | **Abgelöst 2026-12-03 durch E-82** (fünf Bausteine statt n8n-artigem Baukasten). **Workflow-Modul neu als grafischer Builder** (Knoten und Kanten statt Schrittliste), angelehnt an n8n, aber kein Klon. Bestehende Workflows müssen nicht migriert werden; das Workflow-Modul darf intern komplett ersetzt werden, andere Bereiche nur minimal angepasst. Ersetzt die Schrittliste aus E-66 (Dateien, Auslöser und Postfach bleiben) | Auftrag David |
| E-80 | 2026-12-01 | **Geändert durch E-82**: Auslöser stehen im Start-Baustein. **Trigger sind keine Bausteine**: genau ein Start-Baustein; Auslöser (manuell, zeitgesteuert, durch Agent) als Haken in den Workflow-Eigenschaften, mehrere gleichzeitig. Dazu Aktivierungsstatus, Ein- und Ausgaben, Ausführungseinstellungen | Auftrag David |
| E-81 | 2026-12-01 | **Abgelöst 2026-12-03 durch E-82/E-83** (Agent-Baustein mit allen Tools des Agenten, keine KI-Aufgabe ohne Tools, keine Tool-Aufrufe ohne KI). **Zwei KI-Bausteine**: KI-Aufgabe (ohne Tools) und KI-Agent (vorhandener Agent; Tools nur einschränkbar). KI-Ergebnisse sind schema-geprüft, ein finales Ergebnis je Ausführung, begrenzte Korrekturen. **Kein eigener Freigabe-Baustein** – Freigaben und Rückfragen laufen weiter über das Postfach. Tool-Aufrufe deterministisch ohne KI; Tool-Verwaltung getrennt von der Verwendung | Auftrag David |
| E-82 | 2026-12-03 | **Workflow-System radikal vereinfacht**: generische KI-Plattform für Fachabteilungen, keine No-Code-Programmierumgebung. Der grafische Builder bleibt mit **genau fünf Bausteinen**: Start (Auslöser manuell/zeitgesteuert/durch Agent, ohne Verarbeitung – ändert E-80: Auslöser stehen jetzt im Start-Baustein), Input (optional; Texte, Dateien, Parameter), Agent, Orchestrator, Output. Keine eigene visuelle Programmiersprache, keine KI-gestützte Workflow-Erzeugung. Ersetzt E-79 (Anlehnung an n8n) und E-81 | Auftrag David |
| E-83 | 2026-12-03 | **Zurückgebaut, nicht nur ausgeblendet** (samt Backend und Datenmodell): direkte MCP-Tool-Bausteine, Bedingungen und Verzweigungen, Schleifen, Freigabe- und Quality-Gate-Bausteine, Variablenzuordnungen und Ausdrücke, Tool-Verwaltung. Fachliche Aktionen nur über Agenten und ihre Tools; keine SAP-, Jira- oder Confluence-Logik in der Engine. Damit entfällt E-67 (Regel je Tool-Schritt): Es gelten die Regeln der Agenten | Auftrag David |
| E-84 | 2026-12-03 | **Geändert durch E-91** (Agentenliste, Modell und Höchstzahl beim Orchestrator-Agenten statt im Baustein). **Orchestrator**: wählt aus den ausgewählten Agenten selbst, wen er wann beauftragt; Agenten melden ihm ihre Ergebnisse; er bewertet, beauftragt erneut und reagiert auf Fehler. Reihenfolge nicht grafisch; **Höchstzahl der Aufträge** gegen Endlosschleifen; während des Laufs sichtbar, wen er beauftragt hat, was zurückkam und wie er entschieden hat | Auftrag David |
| E-85 | 2026-12-03 | **Output**: Markdown, strukturierte Tabelle, Datei – flexibel ohne eigene Komponenten. Kein frei erzeugtes HTML, kein ausführbares JavaScript | Auftrag David |
| E-86 | 2026-12-03 | **Stapelverarbeitung** als Option an Agent und Orchestrator: einmal oder für jedes Element einer strukturierten Liste, als eigenständige Teilausführungen mit begrenzter Parallelität. Braucht eine Teilausführung eine Freigabe, pausiert nur sie. Ergebnisse werden zusammengeführt. Zustände, offene Aktionen und Zwischenergebnisse persistent. Kein Schleifen-Baustein, keine Ausdruckssprache | Auftrag David |
| E-87 | 2026-12-03 | **Freigaben sind eine Plattformfunktion**, kein Baustein: vorhandene Regeln, Freigaben, Postfach, Vergleich und Rückgängig gelten weiter (E-68 bleibt). Bei einer **abgelehnten** Freigabe reagiert der Agent bzw. Orchestrator darauf (der Lauf geht weiter). Beim Fortsetzen pausierter Workflows keine doppelten Tool-Ausführungen | Auftrag David |
| E-88 | 2026-12-03 | **Alte Workflow-Definitionen**: kein unbeabsichtigter Datenverlust; nicht kompatible Dateien eindeutig als solche kennzeichnen | Auftrag David |
| E-89 | 2026-12-03 | **Qualitätsprüfungen** steuern vorerst Agenten, Skills und Orchestrator; nicht als technisch garantiert darstellen, solange nicht verifiziert | Auftrag David |
| E-90 | 2026-12-03 | **Ausbau der Workflows**: (1) Benachrichtigung, wenn ein Lauf wartet oder fertig ist, und Zähler in der Navigation; (2) fehlgeschlagene Elemente eines Stapels erneut ausführen; (3) Probelauf – jedes verändernde Tool braucht in diesem Lauf eine Freigabe; (5) Orchestrator als Fähigkeit von Agenten (E-91). Kostenschätzung, Vorlagen, Übersicht je Workflow und Rückmeldung zum Ergebnis vorerst nicht | Antwort David auf Claudes Liste |
| E-91 | 2026-12-03 | **Orchestrator ist eine Fähigkeit von Agenten**: Auf der Agenten-Seite „Darf beauftragen“ (Agenten anhaken, Höchstzahl der Aufträge). Ein solcher Agent hat das Tool `agent_beauftragen` **im Chat** und ist im **Orchestrator-Baustein** wählbar; Agentenliste, Modell und Höchstzahl stehen beim Agenten statt im Baustein (ändert E-84). Er arbeitet mit seinen eigenen Tools wie jeder Agent (ersetzt V-29: keine eigene Sitzung ohne MCP-Tools). Beauftragte Agenten beauftragen selbst niemanden. Im Chat: Aufträge als Karten, Freigaben der Beauftragten im selben Chat, Abbrechen hält sie mit an | Vorschlag Claude, von David beauftragt |
| E-92 | 2026-12-07 | **Ablauf-Baum**: Was ein Workflow-Lauf tut und getan hat, steht als **Baum** da – Bausteine, darunter Elemente und Aufträge, darunter die Tool-Aufrufe, Rückfragen und Nachrichten jedes Agenten, live. Geordnet danach, **welcher Agent was gemacht hat**. Derselbe Baum in der Lauf-Ansicht, in der Workflow-Karte im Chat und für die Aufträge eines Orchestrators im Chat (**ersetzt die Auftragskarten**) | Antwort David auf Claudes Vorschlag (Baum statt dynamischer Graph-Fläche) |
| E-93 | 2026-12-07 | **Abbrechen auf jeder Ebene**: einzelner **Auftrag** (der Orchestrator erfährt es und macht weiter), ganzer **Baustein** samt allem darin, und weiterhin der **ganze Lauf** | Antwort David („beides, und den ganzen Workflow“) |
| E-94 | 2026-12-07 | **Die bekannten Lücken der Plattform werden geschlossen**: lesbare Darstellung im Postfach, Filter und Suche, Übergabenotiz (V-10, Weg 2), Instructions/Skills löschen und umbenennen, Verbrauch live, getrennte Arbeitsordner für gleichzeitige Chats, MCP-Server über HTTP, alte Freigabewege ausbauen. Stand: [13-luecken-geschlossen](13-luecken-geschlossen.md) | Antwort David („behebe mal die Punkte aus 3“) |
| E-95 | 2026-12-07 | **ABAP vorerst nur in `$TMP`** – bestätigt E-13; Transporte bleiben zurückgestellt | Antwort David |
| E-96 | 2026-12-07 | **SAP-Anmeldung möglichst ganz im Hintergrund** (ohne Edge-Fenster und ohne Zertifikat anzuklicken); nur wenn das nicht geht, sichtbar wie bisher | Antwort David |
| E-97 | 2026-12-07 | **Rückgängig nur für Gespeichertes**: Änderungen, die nur im Workspace liegen, entsprechen nicht dem Stand im SAP – dafür braucht es kein Rückgängig. **Geändert durch E-109**: Undo verwirft auch Entwürfe | Antwort David |
| E-98 | 2026-12-07 | **Keine parallelen Zweige im Workflow**, solange ein Orchestrator mehrere Agenten gleichzeitig arbeiten lassen kann (das kann er: mehrere `agent_beauftragen` in einer Antwort laufen parallel, mit Test abgesichert) | Antwort David |
| E-99 | 2026-12-07 | **Im Chat kein Fortsetzen unterbrochener Aufträge nach einem Neustart** – der Chat ist für die direkte Arbeit; ein Neustart darf ihn unterbrechen | Antwort David |
| E-100 | 2026-12-07 | **Dateien fast aller Art als Eingabe** – im Chat und in Workflows (Text, PDF, Office, Bilder …), soweit ohne großen Aufwand | Antwort David („das wäre cool, auch im Chat“) |
| E-101 | 2026-12-07 | **Benachrichtigungen bleiben, wie sie sind** (Browser, nur bei offenem Fenster) | Antwort David |
| E-102 | 2026-12-07 | **Tool-Karten im Chat lesbar** wie das Postfach: Kurzfassung in der Kopfzeile, Argumente als Tabelle bzw. Vorschau, JSON per Knopf; ebenso im Ablauf-Baum | Antwort David („Tool-Karten finde ich gut“) |
| E-103 | 2026-12-07 | **Keine PDFs** – weder im Chat noch in Workflows. Ausgelesener PDF-Text war David zu viel des Guten; `unpdf` ist wieder entfernt. Auch **keine Texterkennung** und **keine alten Formate** (.doc/.xls/.ppt/.msg). Ändert E-100 und V-41 | Antwort David („will ich PDF komplett raus“) |
| E-104 | 2026-12-07 | **Arbeitsordner aufräumen**: Löschen eines Chats löscht seinen Arbeitsordner mit; Reste früher gelöschter Chats räumt ein Knopf auf der Seite „Einrichtung“ auf (nach Rückfrage). Ändert V-38 („Ordner bleiben liegen“) | Antwort David („ja aufräumen“) |
| E-105 | 2026-12-07 | **Kopier-Icon statt Export**: an jeder Antwort des Agenten und an jedem Abschnitt eines Workflow-Ergebnisses. Chat verzweigen, Suche über alle Chats und Export für später gemerkt (07-roadmap) | Antwort David |
| E-106 | 2026-12-07 | **Bewusst noch nicht**: Tool-Regel *verbieten* → *erlauben* wirkt erst in der nächsten Sitzung (reicht so); im Builder reicht „Verwerfen“; Statistik, Versionsverlauf und Vorlagen für Workflows erst nach Davids Test; ob der Ablauf-Baum bei großen Läufen flüssig bleibt, prüft David; Voice Agent im Chat (N2) kommt mit der Überarbeitung der ganzen Oberfläche | Antwort David |
| E-107 | 2026-12-08 | **Chat in Runden: Prozess und Ergebnis getrennt**. Nach Davids Nachricht steht nur eine leise Zeile mit der **aktuellen Aktion** (welches Tool läuft, welche Freigabe wartet, was das Modell denkt). Aufgeklappt zeigt sie den **ganzen Verlauf** in der richtigen Reihenfolge – deutlich zurückhaltender als die Antwort, die groß darunter steht. Alles etwas kleiner als bisher. Stand: [14-oberflaeche-neu](14-oberflaeche-neu.md) | Auftrag David |
| E-108 | 2026-12-08 | **Code-Änderungen immer nach der Antwort**: je Objekt Name und +/− Zeilen, aufklappbar zum genauen Vergleich wie bisher, mit **Keep** und **Undo**. Ersetzt die Änderungskarten im Verlauf (E-64, E-65 bleiben als Funktion) | Auftrag David |
| E-109 | 2026-12-08 | **Keep speichert und aktiviert**, falls noch nicht geschehen; **Undo baut zurück**. Damit gilt Undo auch für Ungespeichertes (verwirft den Entwurf) – ändert E-97 | Auftrag David („bei Keep muss gespeichert und aktiviert werden“) |
| E-110 | 2026-12-08 | **Rückfragen als Fragedialog direkt im Chat** | Auftrag David |
| E-111 | 2026-12-08 | **Modell unter dem Eingabefeld**: Auswahl des Modells, **Thinking Effort als Schieberegler**, Context Window einstellbar, aber **nicht** als Schieberegler. Nur anbieten, was das gewählte Modell kann | Auftrag David |
| E-112 | 2026-12-08 | **Sprechen im Chat statt auf eigener Seite**; die Seite „Sprechen“ ist aus der Navigation entfernt. Der Sprachassistent antwortet schnell und ist **nur der Kommunikationsweg**: Arbeit gibt er an den Agenten des Chats (ggf. Orchestrator) weiter, Ergebnisse und offene Freigaben sagt er an. Ersetzt „nur reden, ohne Tools“ aus E-73 | Davids Idee, Umsetzung Claude („setze es so um“) |
| E-113 | 2026-12-08 | **Dunkles, ruhiges Design** nach dem Vorbild von Claude/ChatGPT im Dark Mode statt Weiß/Blau; Seitenleiste mit „Neuer Chat“, Seiten und allen Chats | Auftrag David |
| E-114 | 2026-12-08 | **Keine versteckten Funktionen – alles sichtbar.** Was die App von sich aus tut oder einem Modell mitschickt, steht in der Oberfläche: Werkzeug-Aufrufe und Meldungen des Sprachassistenten im Sprach-Panel, sein fest Eingebautes (Werkzeuge, Regeln) auf der Agenten-Seite statt wirkungsloser Einstellungen, Hinweise der App und Übergabenotizen unter Davids Nachricht. Gilt für alles, was neu gebaut wird. Stand: [14-oberflaeche-neu](14-oberflaeche-neu.md), „Nichts versteckt“ | Auftrag David („baue keine versteckten Funktionen, alles soll sichtbar sein“) |
| E-115 | 2026-12-08 | **Welches Modell wann gilt**: Im Chat gilt die Wahl unter dem Eingabefeld (Modell, Thinking Effort, Context Window); **neue Chats übernehmen die zuletzt gewählte**, bis David sie ändert („Automatisch“ = Copilot wählt). Das Modell auf der Agenten-Seite („Modell bei Aufträgen“) gilt **nur, wenn der Agent beauftragt wird**: vom Sprachassistenten, von einem Orchestrator (im Chat oder Workflow) oder von einem Workflow. Unter der Antwort steht dann „Modell des Agenten“. Ändert E-34 und E-51. Stand: [14-oberflaeche-neu](14-oberflaeche-neu.md), „Nachgebessert“ | Auftrag David |
| E-116 | 2026-12-08 | **Der Sprachassistent kann den Agenten des Chats wechseln** (`agenten_auflisten`, `agent_wechseln`) – wie die Agenten-Auswahl im Chat, nur auf Wunsch des Nutzers bzw. nach kurzer Rückfrage, nie zu sich selbst | Auftrag David („er kann nicht weitermachen, wenn er den falschen auswählt“) |

## Erkenntnisse aus Phase 0 (Privatrechner, 2026-11-13)

Gemessen mit `@github/copilot-sdk` 1.0.32 (Laufzeit 1.0.110) über Davids privaten GitHub-Login.
Auf dem Firmenrechner mit der Business-Lizenz noch zu bestätigen.

| Thema | Befund |
|---|---|
| Copilot auf dem Privatrechner | Läuft entgegen E-24 doch: das SDK nutzt den vorhandenen `gh`-Login (ThaaaDaPo). Ob das für Tests genutzt werden darf, entscheidet David (offene Frage K1) |
| Eigene Tools | funktionieren; Parameter als einfaches JSON-Schema, kein zod nötig |
| MCP-Server | Anbindung per `mcpServers` funktioniert; Tool heißt zur Laufzeit `<server>-<tool>`, z. B. `pruef-echo` |
| Abfangen | `onPreToolUse` meldet jeden Aufruf; `onPermissionRequest` liefert `kind` = `custom-tool`, `mcp`, `write` u. a. Bei `write` sind `fileName`, `diff` und `newFileContents` enthalten → Vorher/Nachher fürs Postfach ist direkt verfügbar |
| Dateizugriff begrenzen | Ablehnen von Schreibzugriffen außerhalb des Arbeitsordners über `onPermissionRequest` funktioniert |
| Sitzung fortsetzen | `resumeSession` nach vollständigem Neustart der Laufzeit behält den Kontext → Postfach-Antworten können die Sitzung fortsetzen (V-10 Weg 1) |
| Modellliste | Beim privaten Konto leer (nur automatische Auswahl). Bei Business vermutlich gefüllt, zu prüfen |
| Größe/Plattform | Das SDK bringt die Copilot-Laufzeit als Plattformpaket mit (`@github/copilot-sdk-win32-x64`, ca. 190 MB). `node_modules` darf deshalb nicht vom Mac mit ins ZIP; Nexus muss das Paket liefern |
| Node-Version | `abap-adt-api` verlangt Node ≥ 22.15, das SDK ≥ 22.12 → Mindestversion 22.15. Damit ist das eingebaute SQLite ohne Schalter nutzbar (V-08 bleibt) |

## Bestätigte Vorschläge (durch E-37)

| Nr. | Vorschlag | Details |
|---|---|---|
| V-01 | ADT-Anbindung als eigener MCP-Server direkt gegen die ADT-REST-Schnittstelle, kein Eclipse | [03](03-adt-integration.md) |
| V-02 | Workspace je Aufgabe mit ausgecheckten Quelltextdateien | [03](03-adt-integration.md) |
| V-03 | „Erst speichern, wenn syntaktisch korrekt" wird im `push`-Tool erzwungen, nicht im Prompt | [03](03-adt-integration.md) |
| V-04 | Tool-Gateway mit Policy je Tool: erlauben / erlauben + melden / Freigabe / verbieten | [02](02-architektur.md) |
| V-05 | Bei Freigabe führt die Plattform den gespeicherten Aufruf aus, nicht der Agent | [04](04-freigabe-postfach.md) |
| V-06 | Schreibende Tools des bestehenden SAP-MCP für Agenten ausblenden (ein Schreibweg) | [03](03-adt-integration.md) |
| V-07 | Agenten als Daten in der Datenbank, in der UI konfigurierbar | [02](02-architektur.md) |
| V-08 | SQLite über das in Node eingebaute Modul (keine nativen Zusatzpakete → ZIP-Übertragung unkritisch) | [02](02-architektur.md) |
| V-09 | Monorepo: `apps/server`, `apps/web`, `packages/shared`, `packages/adt-mcp` | [02](02-architektur.md) |
| V-10 | Kontext nach Postfach-Antwort: Session-Wiederaufnahme **plus** Übergabenotiz je Eintrag als Absicherung | [04](04-freigabe-postfach.md) |
| V-11 | Paket-Sperre im ADT-MCP: schreibt nur in erlaubte Pakete, technisch erzwungen | [03](03-adt-integration.md) |
| V-12 | Simulierte Gegenstellen (SAP, Jira/Confluence) für die Entwicklung auf dem Privatrechner; Diagnosebefehl für den Firmenrechner | [07](07-roadmap.md) |
| V-13 | Orchestrator als spätere Ausbaustufe: feste Abläufe wo möglich, Agent nur fürs Zerlegen und Verteilen | [02](02-architektur.md) |
| V-14 | Credit-Budget je Lauf und Gesamtanzeige in der App | [02](02-architektur.md) |
| V-15 | Agenten-Laufzeit hinter einer schmalen Schnittstelle, mit simulierter Laufzeit (Drehbuch statt Modell) für Tests auf dem Privatrechner | [07](07-roadmap.md) |
| V-16 | Abgelaufene SAP-Anmeldung: Lauf pausiert, Hinweis in der App, nach erneuter Anmeldung geht es weiter | [03](03-adt-integration.md) |
| V-17 | Wenige, verbreitete, fest versionierte Abhängigkeiten; Liste vorab zur Prüfung gegen Nexus | [07](07-roadmap.md) |

## Vorschläge Workflows (offen)

Von Claude beim Bau so umgesetzt; bitte bestätigen oder ändern. Details in
[12-workflow-builder](12-workflow-builder.md). V-18 bis V-25 stammen aus dem Builder vom 2026-12-01;
mit dem Umbau auf fünf Bausteine (E-82, E-83) sind die meisten davon entfallen.

| Nr. | Vorschlag | Grund |
|---|---|---|
| V-18 | Fläche mit **React Flow** (`@xyflow/react` 13.0.3, reines JavaScript, neu für Nexus); eigenes einfaches „Aufräumen“ statt Layout-Paket | Verbreitet, React, kein natives Paket |
| V-19 | Strukturierte Ergebnisse von Agent und Orchestrator über **`ergebnis_melden`** (Tool-Aufruf mit Schema, strenge Prüfung im Backend), nicht über die native `responseSchema` des SDK | Läuft mit jedem Modell; hier prüfbar |
| V-20 | ~~Anpassungen der Tool-Bausteine in **`<Workflow-Ordner>/tool-bausteine.json`**, getrennt von den MCP-Angaben in der Datenbank~~ | Überlebt neues Auslesen, reist mit den Workflows per ZIP – **entfallen (E-83)** |
| V-21 | ~~**Fingerabdruck** aus MCP-Vertrag und Anpassung je Tool-Baustein; weicht er ab, ist der Workflow nicht lauffähig, bis der Baustein im Builder bestätigt ist~~ | **entfallen (E-83)** |
| V-22 | ~~**Fehlende Werte sind Fehler** (Bezug ins Leere, Bedingung auf nicht gelaufenen Pfad); Bedingungen können ausdrücklich „als Nein“ werten~~ | **entfallen (E-83)** |
| V-23 | ~~Schleife: **mehr Elemente als die Höchstzahl = Fehler** statt Abschneiden; Text nie automatisch als Liste~~ | **ersetzt durch V-27** |
| V-24 | ~~**Zusammenführen**: Baustein mit mehreren Eingängen läuft, sobald alle Vorgänger entschieden sind und mindestens ein Eingang aktiv ist; sonst übersprungen. Ausführung strikt nacheinander~~ | **entfallen (E-83)** |
| V-25 | ~~**Wiederholungen nie bei verändernden Tools**; ein mitten im Aufruf unterbrochener verändernder Aufruf läuft beim Fortsetzen nur nach Bestätigung erneut~~ | **ersetzt durch V-28** |
| V-26 | **Daten ohne Zuordnung**: Jeder Agent und Orchestrator bekommt die Eingaben und die Ergebnisse **aller** Bausteine davor, als Daten markiert. Im Stapel statt der Liste nur das eine Element | Keine Ausdrücke, nichts zu verdrahten; der Agent wählt anhand seiner Aufgabe |
| V-27 | **Stapel**: 1–5 gleichzeitig (Standard 3), höchstens **100 Elemente** (mehr = Fehler, nichts abgeschnitten). Ergebnis je Element in Listenreihenfolge; fehlgeschlagene Elemente stehen mit `fehler` darin, der Baustein scheitert nur, wenn alle scheitern | Ein kaputtes Ticket soll den Wochenbericht nicht verhindern |
| V-28 | **Fortsetzen nach Neustart**: offene Freigaben bleiben bestehen (statt verworfen); weiter in derselben Sitzung; nach der Freigabe führt **die Plattform den gespeicherten Aufruf genau einmal** aus und sagt es dem Agenten; gültig gemeldete Ergebnisse werden sofort gespeichert | Keine doppelte Wirkung im Zielsystem, nichts geht verloren |
| V-29 | ~~Orchestrator als eigene Sitzung ohne MCP-Tools~~ – **geändert durch E-91**: der Orchestrator ist ein Agent mit eigenen Tools. Bleibt als Vorschlag: begründet jeden Auftrag in einem Satz; Standard **12 Aufträge** (einstellbar 1–50, beim Agenten); derselbe Agent behält seine Sitzung über mehrere Aufträge; Beauftragte bekommen im Workflow Auftrag plus Eingabedaten | Nachvollziehbare Entscheidungen, Grenze gegen Endlosschleifen |
| V-30 | **Input** höchstens einmal je Workflow; **Dateien als Text** (bis 200 000 Zeichen), Inhalt geht an die Agenten – seit E-100 jede Art, der Text wird ausgelesen (V-42) | Einfach; Binärdateien bräuchten eigene Wege |
| V-31 | **Beispiel-Workflows** mit sprechenden Kennungen der Orchestrator-Agenten (`jira-orchestrator`, `diskussionsleitung`) und ihrer Agenten (`projektmanager`, `coding-agent` …, als Notiz am Baustein); bis es sie gibt, zeigt der Builder „nicht lauffähig“. Die Ticket-Qualitätsprüfung nutzt den Standard-Agenten | Agenten richtet David selbst ein (E-62) |
| V-32 | **Bremse für den Orchestrator im Chat**: nur die Höchstzahl der Aufträge **je Nachricht** von David; kein Credit-Limit je Nachricht (E-60 bleibt). Der Verbrauch steht wie immer unter der Antwort und in den Aufträgen | Davids Frage dazu ist offen (05, W3); die Höchstzahl wirkt sofort, ein Credit-Limit wäre eine neue Einstellung |
| V-33 | **Probelauf**: Ohne Freigabe laufen nur Tools mit MCP-Angabe `readOnlyHint` („nur lesend“); unbekannte gelten als verändernd; „Verbieten“ bleibt. Workflows, die ein Agent im Probelauf startet, sind auch Probeläufe. Nicht erfasst: Dateien im Workspace, die Copilot mit eingebauten Werkzeugen schreibt | Die Angabe des Servers ist das Einzige, was die App über „ändert etwas“ weiß; der Workspace ist lokal |
| V-34 | **Benachrichtigungen** über die Benachrichtigungen des Browsers (Edge → Windows), nur wenn das Fenster nicht vorne ist; bei „wartet“, „erfolgreich“, „fehlgeschlagen“, „abgebrochen“. Zähler an „Workflows“: Läufe, die warten oder unterbrochen sind | Kein Paket, kein Dienst; doppelte Meldungen bei mehreren Fenstern fasst Windows zusammen |
| V-35 | **Fehlgeschlagene wiederholen**: nur die fehlgeschlagenen Elemente, in **neuen Sitzungen**; alle Bausteine hinter dem Stapel laufen danach neu. Nur bei fertigen oder fehlgeschlagenen Läufen | Ein frischer Anlauf statt der Sitzung, in der es schiefging; Folgebausteine brauchen die neuen Daten |
| V-36 | **Ablauf-Baum ohne eigenes Log**: Der Server baut ihn bei jeder Anfrage aus Protokoll, Verlauf der Aufgaben, Postfach und Verbrauch. Live über einen Hinweis „Ablauf geändert“ (je Lauf bzw. Chat), die Oberfläche lädt höchstens alle 300 ms nach. Laufendes, Wartendes, Fehlgeschlagenes aufgeklappt, Erledigtes zu; Tool-Aufrufe als Marken (Klick zeigt Argumente und Ergebnis, gekürzt auf 1 500 Zeichen – vollständig im Verlauf). Credits je Knoten = eigener Verbrauch des Agenten in diesem Abschnitt. Workflows, die ein Agent startet, hängen als eigener Zweig darunter | Eine Wahrheit statt zweier Logs; nichts kann auseinanderlaufen |
| V-37 | **Was Abbrechen bewirkt**: Auftrag → „abgebrochen“, wartende Freigaben verworfen, der Orchestrator bekommt „vom Nutzer abgebrochen – nicht unverändert wiederholen“ und macht weiter. **Element** → nur dieses endet (wie ein Fehler), der Stapel läuft weiter. **Baustein anhalten** → kein neues Element startet, alle Agenten darin enden, der Lauf endet **„fehlgeschlagen“ und lässt sich mit „Erneut versuchen“ fortsetzen** (Lauf abbrechen bleibt endgültig). Abgebrochene Elemente zählen bei „Fehlgeschlagene wiederholen“ mit | Anhalten zum Nachsehen, ohne die bisherige Arbeit wegzuwerfen |

## Vorschläge zum Schließen der Lücken (offen)

Von Claude am 2026-12-07 beim Bau so festgelegt (E-94 bis E-101); bitte bestätigen oder ändern. Details in
[13-luecken-geschlossen](13-luecken-geschlossen.md).

| Nr. | Vorschlag | Grund |
|---|---|---|
| V-38 | **Arbeitsordner je Aufgabe**: `<workspace>/aufgaben/<id>` für jeden Chat, jeden beauftragten Agenten und jede Aufgabe eines Workflow-Laufs (auch jedes Stapel-Element). Er ist die Grenze der Datei-Werkzeuge. MCP-Server bekommen ihn über den Platzhalter **`{workspace}`** (der ADT-MCP so: `--workspace {workspace}`). Ordner bleiben nach dem Löschen eines Chats liegen | Gleichzeitige Agenten schreiben nie in dieselbe Datei; nichts wird ungefragt gelöscht. **Geändert durch E-104**: Löschen eines Chats nimmt seinen Ordner mit |
| V-39 | **Argumente im Postfach** nach üblichen Namen erkennen (issueKey/schluessel + status → „ABAP-124 → In Arbeit“, title + space → Seite, comment → Kommentar), lange Texte als Markdown bzw. gereinigtes HTML, Quelltext unverändert; JSON per Knopf | Die echten Server am Firmenrechner benennen ihre Argumente selbst; feste Tool-Namen kennt die App nicht |
| V-40 | **Übergabenotiz** nur, wenn die Sitzung sich nicht fortsetzen lässt: bisheriger Verlauf ohne KI (Nachrichten, Tool-Aufrufe mit gekürztem Ergebnis, Aktionen), höchstens 40 000 Zeichen, das Neueste zuerst behalten; Hinweis im Chat | Kein Abbruch mehr bei verlorener Sitzung; kostet nur bei Bedarf Tokens |
| V-41 | ~~**PDF-Text über `unpdf` 2.2.3**~~ – **ersetzt durch E-103: keine PDFs**, `unpdf` entfernt. Office (docx/xlsx/pptx/odt/ods/odp) mit eigenem kleinem ZIP-Leser, ohne Paket. Alte Formate (.doc/.xls/.ppt/.msg) werden nicht ausgelesen | Wenige Abhängigkeiten (V-17); bewusst nicht die neueste Version 3.0.0 vom selben Tag |
| V-42 | **Anhänge**: bis 25 MB je Datei, 60 MB und 10 Dateien je Nachricht. Ablage im Arbeitsordner unter `eingaben/`, ausgelesener Text daneben als `.txt`. In der Nachricht steht Text bis 30 000 Zeichen (alle Dateien zusammen) als Daten markiert, längerer nur als Verweis. PNG/JPEG/GIF/WebP gehen als Bild ans Modell. Workflows: Text bis 200 000 Zeichen im Eingabewert, Bilder an jeden Agenten, der die Eingabe bekommt | Großzügig, ohne das Kontextfenster zu sprengen |
| V-43 | **Hintergrund-Anmeldung** mit eigenem Edge-Profil der App (`daten/adt/edge-profil`): Zertifikat automatisch (Einstellung wie `AutoSelectCertificateForUrls`, für die SAP-Adresse und `*`, optional nach Aussteller), Windows-Anmeldung für den SAP-Host erlaubt, 30 s unsichtbar, danach sichtbar wie bisher. Abschaltbar unter MCP-Server → ADT | Keine Administratorrechte nötig; im schlimmsten Fall wie bisher |
| V-44 | **MCP über HTTP**: Streamable HTTP und älteres SSE; Kopfzeilen (z. B. `Authorization`) stehen im Klartext in der Datenbank, wie Umgebungsvariablen. Ungenutzte Verbindungen des eigenen MCP-Clients schließen nach 10 Minuten | Einfach; die Datenbank liegt ohnehin nur unter Davids Benutzer |

## Vorschläge zur neuen Oberfläche (offen)

Von Claude am 2026-12-08 beim Bau so festgelegt (E-107 bis E-113); bitte bestätigen oder ändern. Details in
[14-oberflaeche-neu](14-oberflaeche-neu.md).

| Nr. | Vorschlag | Grund |
|---|---|---|
| V-45 | **Der Sprachassistent darf freigeben, verwerfen und Rückfragen beantworten – nur auf Davids ausdrückliches Wort** (Tool `entscheiden`, gleicher Weg wie die Knöpfe). Dazu `an_agent_geben`, `stand_abfragen`, `agent_anhalten`; keine MCP-Server | Freihändig arbeiten, ohne dass er eigenmächtig etwas ausführt |
| V-46 | **Ansagen**: wenn der Agent des Chats fertig ist, abgebrochen wurde oder eine neue Freigabe/Rückfrage wartet – erst, wenn gerade niemand spricht und keine Antwort läuft | Nicht dazwischenreden, nichts verpassen |
| V-47 | **Ein Gespräch gehört zu genau einem Chat**; Chat wechseln beendet es. Die erste Äußerung bekommt den Stand des Chats vorangestellt | Klarer Bezug, kein Agent im falschen Chat |
| V-48 | **Undo im Einzelnen**: gespeicherte Änderungen in umgekehrter Reihenfolge zurücknehmen; ist das Objekt in dieser Runde angelegt worden, wird es gelöscht; ein Entwurf holt die Dateien wieder vom System. Keep/Undo sind gesperrt, solange der Agent arbeitet; der Agent erfährt es mit der nächsten Nachricht | Entspricht dem, was „zurückbauen“ meint, ohne Überraschungen |
| V-49 | **Fragedialog**: 1–4 Fragen, je bis zu 6 Vorschläge, eine oder mehrere wählbar, eigene Antwort immer möglich; die Antwort geht als „1. Frage → Antwort“ an den Agenten. Der alte Aufruf mit nur `frage` geht weiter | Kurz und für alle Modelle verständlich |
| V-50 | **Regler im Chat legen das Modell fest**: Steht der Chat auf dem Standard des Agenten und David bewegt Thinking Effort oder Context Window, gilt danach das Modell des Agenten fest für diesen Chat. Context Window als Umschalter Standard/lang | Sonst hätte die Einstellung keine Wirkung |
| V-51 | **Denken anzeigen, wenn Copilot es liefert** (`assistant.reasoning`); keine Zusammenfassung beim SDK anfordern. Gespeichert wird nur der fertige Gedanke | Kostet nichts extra; ob die Firmen-Modelle ihn liefern, zeigt die Abnahme |
| V-52 | **Farben**: Hintergrund #212121, Seitenleiste #171717, Flächen #2a2a2a/#303030, Text #ececec, Akzent warm (#d97757) nur für Auswahl, Regler und Fokus; Hauptknöpfe hell mit dunkler Schrift. Sprechtempo merkt sich der Browser | Ruhig wie Claude/ChatGPT; das Tempo ist eine Vorliebe, keine Einstellung des Agenten |
