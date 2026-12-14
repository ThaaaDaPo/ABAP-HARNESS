# 17 – Instructions & Skills: Editor, Skill-Dateien, Import/Export, Skripte

Status: **gebaut am 2026-12-13, hier in der Simulation mit Chrome durchgeklickt. Die Abnahme am
Firmenrechner steht aus – die Checkliste steht unten.**
Grundlage: Auftrag David vom 2026-12-13, Entscheidungen E-140 bis E-144, Vorschläge V-82 bis V-89.

## Wozu

Bisher war die Seite ein Textfeld mit Vorschau. Skills bestanden in der App nur aus der `SKILL.md`. Weitere Dateien
wurden zwar angezeigt, ließen sich aber weder anlegen noch benutzen: Der Agent durfte sie nicht lesen, und Skripte
konnte er nicht starten, weil die Shell gesperrt ist. Jetzt gibt es:

- einen **schönen Editor** neben dem Markdown-Modus (E-140),
- **Skills mit allen Dateien**: `scripts/`, `references/`, `assets/` und mehr (E-141),
- **Import und Export** einzeln, Import auch aus einem Ordner (E-142),
- **Lesen der Skill-Ordner** für den Agenten (E-143),
- das Werkzeug **`skript_ausfuehren`** für Skripte aus Skills (E-144).

## Gibt es wichtige Abschnitte?

Davids Frage. Die Antwort, die auch den Bausteinen des Editors zugrunde liegt:

**Skills** (offener Standard „Agent Skills“, den Copilot benutzt):

- **Pflicht sind nur `name` und `description`** im Kopf. Die Beschreibung ist das Wichtigste: Nur sie sieht der
  Agent, bevor er den Skill lädt. Sie sagt, *was* der Skill tut und *wann* er gebraucht wird (höchstens 1024 Zeichen).
- Optional im Kopf: `license`, `compatibility` (höchstens 500 Zeichen), `metadata`, `allowed-tools` (experimentell).
- **Im Text gibt es keine Pflichtabschnitte.** Ein `## Workflow` wirkt nicht von selbst. Überschriften geben dem
  Modell nur Struktur. Bewährt haben sich: Wann verwenden, Wann nicht, **Workflow**, Checkliste, **Prüfschleife**,
  Beispiele, Ausgabeformat, Regeln, Fallstricke, Dateien im Skill.
- Die `SKILL.md` sollte kurz bleiben (unter 500 Zeilen). Details gehören nach `references/`, Skripte nach
  `scripts/`, Vorlagen und Bilder nach `assets/`.

**Instructions** (`*.instructions.md`):

- Im Kopf stehen `description` und `applyTo`. `applyTo` wirkt in VS Code und Eclipse. In dieser App gehen
  Instructions immer ganz an die zugeordneten Agenten (wie bisher).
- Im Text ist alles frei. Bewährt haben sich: Kontext, Regeln, Verboten, Namenskonventionen, Beispiele
  (gut/schlecht), Ablauf, Werkzeuge.

## Bedienung

**Navigation → Instructions & Skills.** Links steht die Liste; „+“ neben „Instructions“ bzw. „Skills“ legt neu an,
das Hochladen-Symbol oben öffnet **Importieren** (Datei oder Skill-Ordner) – so seit E-156. Rechts steht die gewählte Instruction oder der gewählte Skill,
oben mit **Exportieren**, **Umbenennen** und **Löschen**.

### Zwei Modi (E-140)

Über der Datei gibt es den Umschalter **Editor | Markdown**. Die App merkt sich die Wahl im Browser (V-88). Beide
Modi arbeiten am selben Entwurf. **Speichern** (auch Strg+S) schreibt die `.md`-Datei, **Verwerfen** nimmt
die Änderungen zurück. Ungespeichertes meldet die App beim Wechseln und beim Schließen des Tabs.

- **Markdown**: die ganze Datei als Text, mit Kopf, wie bisher.
- **Editor**:
  - **Kopf** als Formular. Je Feld steht dabei, was hineingehört. Bei Skills sind das Name (nur Anzeige, geändert
    wird er über „Umbenennen“, weil der Ordner mitgeht), Beschreibung mit Zähler und die optionalen Felder Lizenz,
    Voraussetzungen und Erlaubte Tools (aufklappbar). Bei Instructions sind es Beschreibung und applyTo. Alles
    Weitere, z. B. `metadata:`, steht aufklappbar als Text darunter und bleibt erhalten (V-83). Warnungen erscheinen,
    wenn die Beschreibung fehlt oder zu lang ist, wenn der Name nicht zum Ordner passt oder nicht dem Standard
    entspricht.
  - **Inhalt** als Karten, je Überschrift der Ebene 1 oder 2 eine Karte (V-82), gelesen wie fertiges Markdown. Ein
    Klick öffnet die Karte zum Schreiben. Dann gibt es Überschrift und Ebene (`#`/`##`), eine **Werkzeugleiste**
    (fett, kursiv, Code, H3, Liste, nummeriert, Checkliste, Zitat, Codeblock, Tabelle, Link) und den Hinweis, was in
    diesen Abschnitt gehört. Karten lassen sich nach oben und unten schieben und entfernen.
  - **Abschnitt hinzufügen**: Bausteine je Art (V-84). Was schon da ist, erscheint blasser. „Dateien im Skill“
    füllt sich aus den Dateien, die wirklich im Skill liegen. Dazu gibt es „Leerer Abschnitt“ und „Einleitung“
    (Text vor der ersten Überschrift).
  - Was im Editor nicht angefasst wird, bleibt in der Datei **Zeichen für Zeichen**, wie es war.

Andere `.md`-Dateien im Skill (z. B. `references/regeln.md`) haben dieselben zwei Modi, nur ohne Felder.
Skripte und andere Textdateien öffnen sich als Textfeld. Bilder und andere Binärdateien zeigen eine Vorschau
(bei Bildern) und den Knopf „Herunterladen“.

### Dateien im Skill (E-141)

Rechts neben dem Editor steht der **Dateibaum** als Balken (seit E-163, vorher als Kachel links): oben die `SKILL.md`, darunter **immer** `scripts/`, `references/` und
`assets/`, auch leer, mit einem Satz, wofür sie sind, und danach alles Weitere.

- Je Ordner: **+** für eine neue Datei (Skripte bekommen eine kleine Vorlage mit Argumenten und `SKILL_ORDNER`)
  und **Hochladen** (bis 25 MB je Datei; gibt es die Datei schon, fragt die App, ob sie ersetzt werden soll).
- Je Datei: herunterladen, umbenennen oder verschieben (auch in einen anderen Ordner), löschen.
- Unten: neue Datei, neuer Ordner und Hochladen ganz oben im Skill.
- Skripte (`scripts/*.js|.mjs|.ps1`) tragen die Marke „Skript“.
- Die `SKILL.md` lässt sich hier weder löschen noch umbenennen. Dafür sind „Löschen“ bzw. „Umbenennen“ des
  ganzen Skills da.

### Import und Export (E-142)

- **Exportieren**: eine Instruction als `.md`, ein Skill als **ZIP** mit seinem Ordner (`abap-review/SKILL.md`,
  `abap-review/scripts/…`). Das ZIP schreibt die App selbst, ohne Paket.
- **Datei importieren**: eine `.md` wird zur Instruction (`<name>.instructions.md`, der Name kommt aus dem
  Dateinamen). Ein `.zip` oder `.skill` wird zum Skill.
- **Ordner importieren**: Man wählt einen Skill-Ordner. Die App nimmt die `SKILL.md` mit dem kürzesten Pfad als
  Anfang des Skills und alles darunter mit. Müll wie `.DS_Store`, `__MACOSX` oder `Thumbs.db` bleibt draußen.
- Der Name kommt aus `name:` im Kopf, sonst aus dem Ordner. Die App macht daraus einen erlaubten Namen und passt
  `name:` an den Ordner an. Importiert wird oben in den Instructions-Ordner.
- **Gibt es ihn schon** (gleicher Ordner oder gleicher Name an anderer Stelle), fragt die App: **Ersetzen** (der
  ganze Ordner wird ersetzt, erst nach vollständigem Entpacken) oder **unter anderem Namen** (V-85).
- Grenzen: 500 Dateien und 60 MB je Import. Ein Pfad mit `..` im Archiv wird abgelehnt.

## Was der Agent davon hat

### Skill-Ordner lesen (E-143)

Die Berechtigungsprüfung erlaubt dem Agenten jetzt auch das **Lesen** in den Ordnern **seiner zugeordneten**
Skills. Schreiben bleibt auf den Arbeitsordner der Aufgabe begrenzt. Die Regeln der Umgebung im Systemprompt
sagen ihm das: „Die Ordner deiner Skills (references/, assets/, scripts/) darfst du lesen.“

### Skripte starten: `skript_ausfuehren` (E-144)

Das Copilot SDK hat dafür kein eigenes Werkzeug. Normalerweise startet ein Agent Skripte über die Shell, und die
bleibt gesperrt. Deshalb gibt es ein eigenes Werkzeug der App:

- **Nur Skripte aus `scripts/`** eines zugeordneten Skills, **Node** (`.js`, `.mjs`, mit dem Node der App)
  und **PowerShell** (`.ps1`, `powershell -NoProfile -NonInteractive -File`, die Ausführungsrichtlinie der Firma
  gilt). Andere Arten lehnt die App ab.
- **Ohne Shell**: Die App ruft den Interpreter direkt auf. Die Argumente gehen einzeln mit, ohne `&&`, Pipes oder
  Umleitungen.
- Das Skript startet im **Arbeitsordner der Aufgabe**. `SKILL_ORDNER` und `ARBEITSORDNER` stehen in der Umgebung.
  Nach **120 Sekunden** bricht die App ab. Der Agent bekommt Exit-Code und Ausgabe, je Kanal höchstens
  40 000 Zeichen (V-86).
- **Regel wie bei Tools** (Agenten-Seite → Regeln → „Skripte aus Skills“), **voreingestellt „Freigabe nötig“**.
  Die Freigabe-Karte zeigt Skill, Skript, Argumente und den **Quelltext**. Ausgeführt wird nur genau dieser
  Quelltext: Hat sich das Skript seit der Freigabe geändert, läuft es nicht. Im **Probelauf** eines Workflows
  braucht jedes Skript eine Freigabe. Auch nach einem Neustart lässt sich eine Freigabe im Postfach noch ausführen.
- Angeboten wird das Werkzeug nur, wenn der Agent Skills mit Skripten hat und die Regel nicht „Verbieten“ ist. Die
  Beschreibung nennt die verfügbaren Skripte. Was das Modell davon bekommt, steht auf der Agenten-Seite (E-114).
- Die Regel steht in `tool_regeln` unter dem Schlüssel `skills`. Deshalb darf **kein MCP-Server in `mcp.json`
  `skills` heißen**: Die App meldet das als Fehler.

**Wichtig:** Ein laufendes Skript kann alles, was der Windows-Benutzer kann, auch Dateien außerhalb des
Arbeitsordners ändern oder ins Netz gehen. Das lässt sich nicht abriegeln. Deshalb ist die Freigabe voreingestellt.

## Aufbau

| Datei | Aufgabe |
|---|---|
| [gemeinsam/markdown/kopf.ts](../gemeinsam/markdown/kopf.ts) | Kopf (Frontmatter) lesen und einzelne Werte setzen, ohne YAML-Paket; ersetzt `server/instructions/frontmatter.ts` |
| [gemeinsam/markdown/abschnitte.ts](../gemeinsam/markdown/abschnitte.ts) | Rumpf in Abschnitte zerlegen und Zeichen für Zeichen wieder zusammensetzen |
| [gemeinsam/skills.ts](../gemeinsam/skills.ts) | Standard-Ordner, Skript-Endungen, Schlüssel der Skript-Regel |
| [server/instructions/skill-dateien.ts](../server/instructions/skill-dateien.ts) | Dateien im Skill: auflisten, lesen, schreiben, hochladen, umbenennen, löschen – nur im Skill-Ordner |
| [server/instructions/austausch.ts](../server/instructions/austausch.ts) | Import (`.md`, `.zip`/`.skill`, Ordner) und Export (ZIP) |
| [server/instructions/skript-werkzeug.ts](../server/instructions/skript-werkzeug.ts) | `skript_ausfuehren`: prüfen, Freigabe über das Gateway, ausführen |
| [server/instructions/skript-ausfuehren.ts](../server/instructions/skript-ausfuehren.ts) | Skript ohne Shell starten, Zeitlimit, Ausgabe |
| [server/dateien/zip.ts](../server/dateien/zip.ts) | dazu `schreibeZip` (deflate über `node:zlib`, Prüfsumme über `zlib.crc32`) |
| [server/laufzeit/copilot/berechtigungen.ts](../server/laufzeit/copilot/berechtigungen.ts) | Lesen in den Skill-Ordnern |
| [server/gateway/gateway.ts](../server/gateway/gateway.ts) | Regel für `skills`/`skript_ausfuehren`, im Probelauf immer Freigabe |
| [server/http/routen-instructions.ts](../server/http/routen-instructions.ts) | `/api/instructions/skill/…`, `/export`, `/import` |
| [oberflaeche/seiten/InstructionsSeite.tsx](../oberflaeche/seiten/InstructionsSeite.tsx) | die Seite: Liste, Modi, Speichern |
| [oberflaeche/komponenten/instructions/](../oberflaeche/komponenten/instructions/) | Editor (Kopf-Felder, Abschnitts-Karten, Werkzeugleiste), Vorlagen, Dateibaum, Import |
| [oberflaeche/komponenten/agent/AgentFormular.tsx](../oberflaeche/komponenten/agent/AgentFormular.tsx) | Regel „Skripte aus Skills“ auf der Agenten-Seite (Bereich Skills) |

## Getestet hier

- `npm run typpruefung`, `npm test` (191 Tests). Neu sind 5 in
  [markdown.test.ts](../gemeinsam/markdown/markdown.test.ts) (Kopf mit mehrzeiligen und verschachtelten Werten,
  Abschnitte Zeichen für Zeichen, ändern, einfügen, verschieben), 5 in
  [skills.test.ts](../server/instructions/skills.test.ts) (Dateien im Skill samt Ausbruchsschutz, Export und
  Import mit Konflikt und Ersetzen, Ordner und `.md`, `skript_ausfuehren` mit Freigabe, Verbieten und Fehlern im
  Skript), dazu je einer zu Lesen in Skill-Ordnern und zum reservierten Namen `skills`.
- Eine Kopie der App mit eigenen Daten in der Simulation, in Chrome durchgeklickt:
  - Skill im Editor: Kopf, Karten bearbeiten, Baustein einfügen, Markdown-Modus, Verwerfen.
  - Skript und Instruction öffnen.
  - Neuer Skill, Ordner importieren.
  - Regel auf der Agenten-Seite.
  - Über HTTP: Export als ZIP (mit `unzip` geprüft), Import mit Konflikt und anderem Namen, Hochladen,
    Umbenennen, Ausbruchsversuch, Export einer Instruction.
- **Nicht** getestet: echtes Copilot (E-40). Offen ist, ob Copilot die Dateien eines Skills wirklich über die
  Berechtigung „read“ liest und ob es `skript_ausfuehren` nimmt, wenn ein Skill `node scripts/…` sagt.
  PowerShell (`.ps1`) ist hier nicht getestet (macOS); Node-Skripte schon.

## Abnahme am Firmenrechner

1. `npm install` (keine neuen Pakete), `npm start`. **Instructions & Skills**: Eine vorhandene Instruction und ein
   vorhandener Skill öffnen sich im **Editor** (Kopf als Felder, Abschnitte als Karten)? Umschalten auf
   **Markdown** → dieselbe Datei als Text? Foto.
2. Im Editor eine Karte ändern, einen Baustein (z. B. „Prüfschleife“) einfügen, verschieben, **Speichern** →
   Datei in einem Texteditor öffnen: Nur die geänderten Stellen sind anders, Windows-Zeilenenden bleiben?
3. **Neuer Skill** `test-skript` → in `scripts/` mit **+** `hallo.mjs` anlegen, in `references/` eine Datei
   hochladen. Der Dateibaum zeigt beides?
4. **Exportieren** → ZIP lässt sich im Explorer öffnen? Den Skill löschen, ZIP über **Datei importieren** wieder
   einspielen → alles wieder da? Noch einmal importieren → Frage „ersetzen / anderer Name“?
5. **Ordner importieren** mit einem vorhandenen Skill-Ordner (z. B. aus VS Code) → kommt vollständig an?
6. **Agenten**: `test-skript` einem Agenten zuordnen, speichern → unter „Regeln“ steht „Skripte aus Skills“ mit
   „Freigabe nötig“?
7. Im Chat: „Starte das Skript hallo.mjs aus test-skript mit dem Argument 42“ → Freigabe-Karte mit
   **Quelltext**? Freigeben → Ergebnis mit Exit-Code 0 und Ausgabe?
8. Dasselbe mit einer `.ps1` → läuft, oder kommt eine klare Meldung der Ausführungsrichtlinie? (Foto der Meldung)
9. Ein Skill, dessen `SKILL.md` auf `references/…` verweist → liest der Agent die Datei (Tool-Karte „view“ o. ä.)
   ohne Ablehnung? Eine Datei aus einem **nicht** zugeordneten Skill → abgelehnt?
10. Regel auf **Verbieten** → der Agent bekommt das Werkzeug nicht mehr (neuer Chat)?
