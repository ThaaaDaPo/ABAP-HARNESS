// Öffnet die SQLite-Datenbank (in Node eingebaut, kein Zusatzpaket) und legt die Tabellen an.
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { alleProjektWerkzeuge } from "../../gemeinsam/projekt.ts";

export type Datenbank = DatabaseSync;

export function oeffneDatenbank(datenOrdner: string): Datenbank {
  const db = new DatabaseSync(path.join(datenOrdner, "harness.db"));

  db.exec(`
    CREATE TABLE IF NOT EXISTS aufgaben (
      id          TEXT PRIMARY KEY,
      titel       TEXT NOT NULL,
      status      TEXT NOT NULL,
      sitzung_id  TEXT,
      erstellt_am TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ereignisse (
      nr          INTEGER PRIMARY KEY AUTOINCREMENT,
      aufgabe_id  TEXT NOT NULL REFERENCES aufgaben(id),
      zeitpunkt   TEXT NOT NULL,
      art         TEXT NOT NULL,
      daten       TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS ereignisse_nach_aufgabe ON ereignisse(aufgabe_id, nr);

    -- MCP-Server stehen seit 2026-12-13 in mcp.json, nicht mehr hier (E-139). Die alte Tabelle mcp_server
    -- übernimmt und löscht server/mcp/uebernahme-aus-datenbank.ts beim Start.

    -- Regeln des Tool-Gateways je Agent, Server (Name aus mcp.json bzw. "adt") und Tool.
    -- tool = '*' ist die Standardregel des Servers. Bleiben stehen, wenn ein Server aus mcp.json verschwindet.
    CREATE TABLE IF NOT EXISTS tool_regeln (
      agent_id  TEXT NOT NULL,
      server    TEXT NOT NULL,
      tool      TEXT NOT NULL,
      regel     TEXT NOT NULL,
      PRIMARY KEY (agent_id, server, tool)
    );

    -- Postfach: Vorschläge, die auf Freigabe warten, Meldungen über ausgeführte Aufrufe und
    -- Rückfragen des Agenten. Weitere Spalten werden unten nachgerüstet.
    CREATE TABLE IF NOT EXISTS postfach (
      nr          INTEGER PRIMARY KEY AUTOINCREMENT,
      aufgabe_id  TEXT NOT NULL REFERENCES aufgaben(id),
      art         TEXT NOT NULL,
      server      TEXT NOT NULL,
      tool        TEXT NOT NULL,
      argumente   TEXT NOT NULL,
      ergebnis    TEXT,
      status      TEXT NOT NULL,
      erstellt_am TEXT NOT NULL
    );

    -- Arbeit, die auf den Agenten wartet: Nachrichten aus dem Chat und Fortsetzungen nach
    -- Postfach-Aktionen. Liegt in der Datenbank, damit nach einem Neustart nichts verloren geht.
    CREATE TABLE IF NOT EXISTS warteschlange (
      nr           INTEGER PRIMARY KEY AUTOINCREMENT,
      aufgabe_id   TEXT NOT NULL REFERENCES aufgaben(id),
      text         TEXT NOT NULL,
      aus_postfach INTEGER NOT NULL,
      erstellt_am  TEXT NOT NULL
    );

    -- Agenten (seit Schritt 4). mcp_server (Namen der Server), instructions und skills sind JSON-Listen.
    -- Die Regeln je Tool stehen in tool_regeln (agent_id).
    CREATE TABLE IF NOT EXISTS agenten (
      id           TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      auftrag      TEXT NOT NULL,
      modell       TEXT NOT NULL,
      denkaufwand  TEXT NOT NULL,
      kontext      TEXT NOT NULL,
      mcp_server   TEXT NOT NULL,
      instructions TEXT NOT NULL,
      skills       TEXT NOT NULL,
      erstellt_am  TEXT NOT NULL
    );

    -- Verbrauch je Modellaufruf (seit Schritt 4). lauf fasst die Aufrufe einer Nachricht zusammen.
    -- Bleibt stehen, wenn ein Chat gelöscht wird: Verbraucht ist verbraucht.
    CREATE TABLE IF NOT EXISTS verbrauch (
      nr             INTEGER PRIMARY KEY AUTOINCREMENT,
      aufgabe_id     TEXT NOT NULL,
      agent_id       TEXT NOT NULL,
      lauf           TEXT NOT NULL,
      modell         TEXT NOT NULL,
      eingabe_tokens INTEGER NOT NULL,
      ausgabe_tokens INTEGER NOT NULL,
      cache_tokens   INTEGER NOT NULL,
      nano_aiu       INTEGER,
      kostenfaktor   REAL,
      zeitpunkt      TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS verbrauch_nach_aufgabe ON verbrauch(aufgabe_id);

    -- Einstellungen, die David in der App vornimmt (seit Phase 3: ADT). wert ist JSON.
    CREATE TABLE IF NOT EXISTS app_einstellungen (
      schluessel TEXT PRIMARY KEY,
      wert       TEXT NOT NULL
    );

    -- Läufe von Workflows (seit Phase 4). definition ist der Stand der Workflow-Datei beim Start,
    -- damit eine spätere Änderung der Datei einen laufenden Lauf nicht durcheinanderbringt.
    -- aufgabe_id: nur bei Läufen aus Phase 4 und dem Builder mit Tool-Bausteinen (feste Tool-Schritte); sonst leer.
    -- chat_aufgabe_id: aus diesem Chat gestartet – Freigaben erscheinen dort statt im Postfach (E-68).
    CREATE TABLE IF NOT EXISTS workflow_laeufe (
      nr                  INTEGER PRIMARY KEY AUTOINCREMENT,
      workflow_id         TEXT NOT NULL,
      workflow_name       TEXT NOT NULL,
      definition          TEXT NOT NULL,
      ausloeser           TEXT NOT NULL,
      eingaben            TEXT NOT NULL,
      status              TEXT NOT NULL,
      aktueller_schritt   TEXT NOT NULL DEFAULT '',
      ergebnis            TEXT,
      fehler              TEXT,
      aufgabe_id          TEXT NOT NULL,
      aufrufer_aufgabe_id TEXT,
      chat_aufgabe_id     TEXT,
      eltern_lauf         INTEGER,
      benachrichtigen     INTEGER NOT NULL DEFAULT 0,
      gestartet_am        TEXT NOT NULL,
      beendet_am          TEXT
    );

    -- Protokoll eines Laufs: je Baustein, je Teilausführung eines Stapels und je Auftrag eines
    -- Orchestrators eine Zeile. schluessel ist die Stelle im Ablauf, z. B. "bewerten[2]" oder
    -- "orchestrator/auftrag3". Beim Fortsetzen werden fertige Zeilen übernommen statt wiederholt.
    CREATE TABLE IF NOT EXISTS workflow_schritte (
      nr           INTEGER PRIMARY KEY AUTOINCREMENT,
      lauf_nr      INTEGER NOT NULL,
      schluessel   TEXT NOT NULL,
      schritt_id   TEXT NOT NULL,
      art          TEXT NOT NULL,
      titel        TEXT NOT NULL,
      durchlauf    TEXT NOT NULL,
      tiefe        INTEGER NOT NULL,
      status       TEXT NOT NULL,
      eingabe      TEXT,
      ergebnis     TEXT,
      meldung      TEXT,
      aufgabe_id   TEXT,
      postfach_nr  INTEGER,
      gestartet_am TEXT NOT NULL,
      beendet_am   TEXT,
      UNIQUE (lauf_nr, schluessel)
    );

    -- Projekte (seit 2026-12-10): ein Thema mit eigenen Chats und einem Gedächtnis aus Markdown-Dateien
    -- im Ordner <workspace>/projekte/<id>. instructions gelten für alle Agenten, die im Projekt arbeiten.
    CREATE TABLE IF NOT EXISTS projekte (
      id           TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      beschreibung TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      erstellt_am  TEXT NOT NULL
    );

    -- Links je Projekt gab es nur einen Tag lang (E-127, ausgebaut mit E-131)
    DROP TABLE IF EXISTS projekt_links;

    -- Geplante Aufgaben (seit 2026-12-13): ein Prompt, den ein Agent nach Zeitplan ausführt.
    -- zeitplan ist JSON (GeplanterZeitplan); projekt_id leer = ohne Projekt.
    CREATE TABLE IF NOT EXISTS geplante_aufgaben (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      prompt      TEXT NOT NULL,
      agent_id    TEXT NOT NULL,
      modell      TEXT NOT NULL,
      denkaufwand TEXT NOT NULL,
      kontext     TEXT NOT NULL,
      projekt_id  TEXT,
      zeitplan    TEXT NOT NULL,
      aktiv       INTEGER NOT NULL,
      hinweis     TEXT NOT NULL DEFAULT '',
      erstellt_am TEXT NOT NULL
    );

    -- Je Ausführung einer geplanten Aufgabe eine Zeile. Der Lauf selbst ist eine Aufgabe mit Herkunft "geplant".
    CREATE TABLE IF NOT EXISTS geplante_laeufe (
      aufgabe_id   TEXT PRIMARY KEY,
      geplant_id   TEXT NOT NULL,
      ausloeser    TEXT NOT NULL,
      gestartet_am TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS geplante_laeufe_nach_aufgabe ON geplante_laeufe(geplant_id, gestartet_am);
  `);

  // Seit Schritt 3. Bestehende Datenbanken (Firmenrechner) bekommen die Spalten nachgerüstet.
  // Bilder, die mit einer eingereihten Nachricht ans Modell gehen (seit 2026-12-07, JSON-Liste absoluter Pfade)
  ergaenzeSpalte(db, "warteschlange", "bilder", "TEXT NOT NULL DEFAULT '[]'");
  // Woher die Nachricht kommt: '' = von David im Chat, 'sprache' = vom Sprachassistenten (bestimmt das Modell, E-115)
  ergaenzeSpalte(db, "warteschlange", "quelle", "TEXT NOT NULL DEFAULT ''");
  // weiter_nach_freigabe gehörte zum Weg ohne Warten (E-45) und wird nicht mehr benutzt; sie bleibt, damit alte Datenbanken passen.
  ergaenzeSpalte(db, "postfach", "weiter_nach_freigabe", "INTEGER NOT NULL DEFAULT 0");
  ergaenzeSpalte(db, "postfach", "antwort", "TEXT");
  ergaenzeSpalte(db, "postfach", "erledigt_am", "TEXT");
  // Modellwahl je Chat (seit Schritt 3)
  ergaenzeSpalte(db, "aufgaben", "modell", "TEXT NOT NULL DEFAULT ''");
  ergaenzeSpalte(db, "aufgaben", "denkaufwand", "TEXT NOT NULL DEFAULT ''");
  ergaenzeSpalte(db, "aufgaben", "kontext", "TEXT NOT NULL DEFAULT 'standard'");
  // Woher die Aufgabe kommt: "chat" (David ist dabei) oder "workflow" (Teil eines Workflow-Laufs).
  // Freigaben aus Chats werden im Chat erledigt, nur die aus Workflows im Postfach (E-52).
  ergaenzeSpalte(db, "aufgaben", "herkunft", "TEXT NOT NULL DEFAULT 'chat'");
  // Agent je Chat (seit Schritt 4). Bestehende Chats gehören dem Agenten, der aus einstellungen.json entsteht.
  ergaenzeSpalte(db, "aufgaben", "agent_id", "TEXT NOT NULL DEFAULT 'standard'");
  // Was der Agent mit der nächsten Nachricht erfahren soll, z. B. dass David eine ADT-Änderung
  // rückgängig gemacht hat (seit Phase 3). Leer = nichts.
  ergaenzeSpalte(db, "aufgaben", "hinweis_fuer_agent", "TEXT NOT NULL DEFAULT ''");
  // Seit Phase 4: Aufgaben eines Workflow-Laufs (Aufgabe des Laufs und KI-Schritte) tragen seine Nummer.
  ergaenzeSpalte(db, "aufgaben", "workflow_lauf", "INTEGER");
  // Workflows, die ein Agent starten darf (JSON-Liste der Kennungen)
  ergaenzeSpalte(db, "agenten", "workflows", "TEXT NOT NULL DEFAULT '[]'");
  // Seit dem Workflow-Builder: je Schritt Fehlerart, Roh-Ergebnis (Antworten der KI) und Anzahl Versuche.
  // (Datenbanken aus dem Builder mit Tool-Bausteinen haben noch test_angaben und iteration – unbenutzt, harmlos.)
  ergaenzeSpalte(db, "workflow_schritte", "fehler_art", "TEXT");
  ergaenzeSpalte(db, "workflow_schritte", "roh", "TEXT");
  ergaenzeSpalte(db, "workflow_schritte", "versuche", "INTEGER NOT NULL DEFAULT 0");
  // Probelauf: jedes verändernde Tool braucht eine Freigabe (seit 2026-12-03)
  ergaenzeSpalte(db, "workflow_laeufe", "probelauf", "INTEGER NOT NULL DEFAULT 0");
  // Agenten, die ein Agent beauftragen darf (Orchestrator), und wie viele Aufträge höchstens (seit 2026-12-03)
  ergaenzeSpalte(db, "agenten", "beauftragt", "TEXT NOT NULL DEFAULT '[]'");
  ergaenzeSpalte(db, "agenten", "max_auftraege", "INTEGER NOT NULL DEFAULT 12");
  // Aufgaben mit Herkunft "auftrag": ein Agent, den ein Orchestrator im Chat beauftragt hat – hier der Chat
  ergaenzeSpalte(db, "aufgaben", "eltern_aufgabe", "TEXT");
  // Chat in einem Projekt (seit 2026-12-10). Leer = normaler Chat. Unter-Chats gehören über eltern_aufgabe dazu.
  ergaenzeSpalte(db, "aufgaben", "projekt_id", "TEXT");
  // Projekt-Werkzeuge, die der Agent in Projekt-Chats bekommt (JSON-Liste). Bestehende Agenten: alle.
  ergaenzeSpalte(db, "agenten", "projekt_tools", `TEXT NOT NULL DEFAULT '${JSON.stringify(alleProjektWerkzeuge)}'`);

  return db;
}

function ergaenzeSpalte(db: Datenbank, tabelle: string, spalte: string, definition: string): void {
  const spalten = db.prepare(`PRAGMA table_info(${tabelle})`).all() as { name: string }[];
  if (!spalten.some((s) => s.name === spalte)) db.exec(`ALTER TABLE ${tabelle} ADD COLUMN ${spalte} ${definition}`);
}
