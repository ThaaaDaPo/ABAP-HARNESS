# 04 – Freigaben und Postfach

Status: **Grundzüge bestätigt durch E-43 bis E-48 (2026-11-24), umgesetzt in Phase 1, Schritt 3.**
**Wo freigegeben wird (E-52, E-54):** Im Chat wartet der Agent mitten im Tool-Aufruf auf David:
Die Vorschlagskarte erscheint sofort, nach *Freigeben* läuft das Tool und der Agent macht mit dem
Ergebnis weiter; eine Nachricht im Eingabefeld ist der Änderungswunsch bzw. die Antwort auf eine
Rückfrage. **Seit Phase 4 (E-72) warten auch Workflows im Aufruf**; entschieden wird im Postfach
oder – wenn ein Agent den Workflow im Chat gestartet hat – im Chat (E-68). Seit 2026-12-03 (E-87):
In Workflows wartet nur die betroffene Aufgabe; **Ablehnen bricht dort nicht ab**, der Agent erfährt
es und reagiert; nach einem Neustart bleiben offene Freigaben bestehen und die Plattform führt sie
nach dem Fortsetzen genau einmal aus, siehe [12-workflow-builder](12-workflow-builder.md). Was unten steht (Vorschlag statt Ausführung, Abschluss ohne KI,
Weitermachen über die Warteschlange), war der ursprüngliche Plan für Workflows. **Seit 2026-12-07
(E-94) ist dieser Weg ausgebaut** (`auf_freigabe_warten` gibt es nicht mehr); die Abschnitte bleiben als
Verlauf. Wird nach einem Neustart im Postfach freigegeben, führt die Plattform den Aufruf aus und setzt
den Agenten mit dem Ergebnis fort. Darstellung je Typ, Filter, Suche und die Übergabenotiz sind gebaut,
siehe [13-luecken-geschlossen](13-luecken-geschlossen.md).
**Seit 2026-12-14 (E-158) bricht Ablehnen nirgends mehr ab** – auch im Chat macht der Agent ohne den Schritt
weiter und sagt, was fehlt; anhalten geht über Stopp. Die Karte im Chat ist eine Zeile (E-157), siehe
[20-chat-spalte](20-chat-spalte.md).
Was noch Vorschlag ist, steht in [08-phase-1](08-phase-1.md) unter „Festlegungen in Schritt 3“.

## Problem

In Eclipse fragt der Agent nach Freigabe und steht dann still. Gewünscht: Der Agent legt seinen
Vorschlag ab, arbeitet an anderem weiter, und David gibt später frei.

## Lösung: Vorschlag statt Ausführung

Ruft ein Agent ein Tool mit Policy `freigabe` auf (z. B. „Confluence-Seite anlegen"), passiert im
Tool-Gateway Folgendes:

1. Der Aufruf wird **nicht ausgeführt**, sondern mit allen Parametern als **Postfach-Eintrag**
   gespeichert.
2. Der Agent bekommt als Tool-Ergebnis: „Als Vorschlag #12 abgelegt, wartet auf Freigabe. Mach mit
   Arbeit weiter, die davon nicht abhängt."
3. Hängt der Rest der Aufgabe am Ergebnis, beendet der Agent den Lauf; die Aufgabe geht auf
   `wartet auf Freigabe`, und der Scheduler startet die nächste Aufgabe.

Bei Freigabe führt **die Plattform** den gespeicherten Aufruf aus – nicht der Agent noch einmal.
Dadurch wird exakt das ausgeführt, was David gesehen hat.

## Zwei Arten von Freigaben (E-44, E-45) – ausgebaut 2026-12-07

| | Freigabe zum Abschluss | Freigabe zum Weitermachen |
|---|---|---|
| Wann | Die Aufgabe ist mit dem Aufruf fertig (z. B. Confluence-Seite anlegen) | Der Agent braucht das Ergebnis, um weiterzumachen |
| Agent | schließt ab | ruft `auf_freigabe_warten` auf und hört auf; kann eine andere Aufgabe übernehmen |
| Freigeben | Plattform führt aus, **ohne KI**; Aufgabe erledigt | Plattform führt aus; Aufgabe kommt mit dem Ergebnis in die Warteschlange und läuft mit Kontext weiter, sobald der Agent frei ist |
| Verwerfen | Aufgabe abgebrochen, ohne KI | ebenso |
| Änderungen anfordern | Agent überarbeitet mit Kontext und legt neu vor | ebenso |

Ein Agent arbeitet immer nur an einer Aufgabe; alles andere wartet in seiner Warteschlange.

## Aktionen im Postfach

| Aktion | Folge |
|---|---|
| Freigeben | Aufruf wird ausgeführt, Ergebnis geht an die Aufgabe |
| Antworten („ändere das so …") | Agent wird mit vollem Kontext fortgesetzt, überarbeitet, legt neuen Stand ab (E-22) |
| Verwerfen | Vorschlag wird nicht ausgeführt, Thema geschlossen |
| Zur Kenntnis genommen | für Meldungen ohne Freigabe (z. B. Vorher/Nachher einer ABAP-Änderung) |
| Rückgängig | nur bei Änderungsmeldungen: stellt den Vorher-Stand wieder her (E-31, Details in [03](03-adt-integration.md)). Seit E-64 an der Änderung im Chat gebaut; im Postfach folgt es mit Phase 4 |

Antworten ist bei **jedem** Eintrag möglich, auch bei reinen Meldungen und bereits erledigten
Themen.

## Kontext nach „Thema beendet" (E-22, V-10)

Anforderung: Der Agent legt ab, das Thema ist für ihn beendet, er macht mit dem nächsten weiter.
Antwortet David später, hat der Agent wieder den Kontext.

Jeder Postfach-Eintrag hängt an einem **Thema** (Aufgabe). Zum Thema gehören dauerhaft:

1. **Der Gesprächsverlauf** des Laufs (alle Nachrichten und Tool-Aufrufe).
2. **Das Arbeitsverzeichnis** mit den Dateien – bleibt liegen, bis das Thema geschlossen wird.
3. **Eine Übergabenotiz**, die der Agent beim Ablegen schreibt: was war das Ziel, was wurde
   getan, welche Entscheidungen und warum, was ist offen. Für David unsichtbar, aber einsehbar.

Bei einer Antwort gibt es zwei Wege, und beide werden vorgesehen (gebaut: Fortsetzen; die
Übergabenotiz greift seit 2026-12-07, wenn sich die Sitzung nicht fortsetzen lässt – ohne KI aus dem
gespeicherten Verlauf gebaut, V-40):

- **Fortsetzen**: die ursprüngliche Session wird wieder aufgenommen und bekommt Davids Antwort.
  Voller Kontext, setzt aber voraus, dass das SDK das zuverlässig kann (E1).
- **Neu aufsetzen mit Übergabenotiz**: ein frischer Lauf bekommt Übergabenotiz, Vorschlag,
  Davids Antwort und das Arbeitsverzeichnis. Funktioniert immer, auch nach Wochen, und ist
  günstiger, weil nicht der ganze alte Verlauf erneut Credits kostet.

Die Übergabenotiz entspricht Davids Idee der „versteckten Dateien am Postfach-Eintrag".

Der Agent ist dabei nicht „derselbe wartende Prozess": Zwischen Ablegen und Antwort läuft nichts
und es wird nichts verbraucht.

## Darstellung je Typ

Der Eintrag soll zeigen, **was passieren würde**, nicht rohe Tool-Parameter (gebaut 2026-12-07 nach
üblichen Argumentnamen, V-39; das JSON bleibt per Knopf sichtbar):

- Confluence-Seite: gerenderte Vorschau, Zielbereich und übergeordnete Seite
- Jira: „Ticket ABC-123 von *In Arbeit* nach *Review*"
- ABAP (falls unter Freigabe): Diff alt/neu, Prüfergebnisse
- Rückfrage des Agenten: Frage mit Antwortfeld (zweiter Eintragstyp neben Freigaben)

## Eintragstypen

1. **Freigabe** – ein konkreter, ausführbarer Tool-Aufruf (z. B. Confluence-Seite)
2. **Änderungsmeldung** – bereits ausgeführt, mit Vorher/Nachher (z. B. lokale ABAP-Änderung)
3. **Rückfrage** – der Agent braucht eine Entscheidung oder Information
4. **Ergebnis** – „Aufgabe fertig, hier die Zusammenfassung"

Benachrichtigung: nur in der App, Teams evtl. später (E-21). Ein Freigebender: David (E-06).

## Zu klären

- Soll ein Vorschlag neu geprüft werden, wenn sich das Ziel inzwischen geändert hat
  (z. B. Seite wurde von jemand anderem bearbeitet)?
