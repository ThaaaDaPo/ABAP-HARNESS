// Seite „Geplante Aufgaben“ (seit 2026-12-13): links alle Aufgaben und „Neue Aufgabe“, rechts die gewählte
// Aufgabe mit ihren Ausgaben – je Lauf das Ergebnis, neueste oben. „Öffnen“ zeigt einen Lauf als Chat zum
// Weiterschreiben. Die Läufe stehen bewusst nicht in der Chat-Liste der Seitenleiste.
import { useCallback, useEffect, useState } from "react";
import type { GeplanteAufgabe, GeplanterLauf } from "../../gemeinsam/geplant.ts";
import type { Projekt } from "../../gemeinsam/projekt.ts";
import type { Agent, ModellInfo } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { GeplanterLaufChat } from "../komponenten/geplant/GeplanterLaufChat.tsx";
import { GeplantFormular } from "../komponenten/geplant/GeplantFormular.tsx";
import { LaufKarte } from "../komponenten/geplant/LaufKarte.tsx";
import { standKlasse, standText, zeitplanText, zeitText } from "../komponenten/geplant/texte.ts";
import { Markdown } from "../komponenten/Markdown.tsx";
import { Zeichen } from "../komponenten/Zeichen.tsx";
import { useGebuendelt } from "../live/useGebuendelt.ts";
import { useUebersicht } from "../live/useUebersicht.ts";

/** So viele Läufe zeigt der Feed zuerst; „Ältere zeigen“ holt jeweils so viele dazu */
const schritt = 30;

interface Eigenschaften {
  geplantId: string | null;
  /** Der geöffnete Lauf (bzw. Unter-Chat darin), sonst null */
  laufId: string | null;
  waehle: (geplantId: string | null, laufId?: string | null) => void;
  projekte: Projekt[];
  zeigeProjekt: (id: string) => void;
  zeigeLauf: (nr: number) => void;
  zeigePostfach: () => void;
}

export function GeplantSeite({ geplantId, laufId, waehle, projekte, zeigeProjekt, zeigeLauf, zeigePostfach }: Eigenschaften) {
  const [liste, setListe] = useState<GeplanteAufgabe[]>([]);
  const [geladen, setGeladen] = useState(false);
  const [agenten, setAgenten] = useState<Agent[]>([]);
  const [modelle, setModelle] = useState<ModellInfo[]>([]);
  /** "neu" = neue Aufgabe anlegen, "aendern" = die gewählte bearbeiten */
  const [formular, setFormular] = useState<"neu" | "aendern" | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  const ladeListe = useCallback(() => {
    api
      .holeGeplante()
      .then((l) => {
        setListe(l);
        setGeladen(true);
      })
      .catch((e: Error) => setFehler(e.message));
  }, []);
  useEffect(ladeListe, [ladeListe]);
  // Läufe ändern ständig ihren Stand – höchstens einmal je halbe Sekunde neu laden
  const ladeGebuendelt = useGebuendelt(ladeListe, 500);
  useUebersicht("geplant", ladeGebuendelt);

  useEffect(() => {
    // Der Sprachassistent redet nur – für Aufgaben ohne Gespräch taugt er nicht
    api.holeAgenten().then((a) => setAgenten(a.filter((x) => x.id !== "sprache"))).catch((e: Error) => setFehler(e.message));
    api.holeModelle().then(setModelle).catch(() => setModelle([]));
  }, []);

  const gewaehlt = liste.find((g) => g.id === geplantId) ?? null;

  function zeige(id: string | null) {
    setFormular(null);
    setFehler(null);
    waehle(id, null);
  }

  // Ein Lauf ist offen: die Chat-Seite des Laufs, links bleibt die Liste
  const rechts = laufId ? (
    <GeplanterLaufChat
      key={laufId}
      aufgabeId={laufId}
      name={gewaehlt?.name ?? "Geplante Aufgabe"}
      zurueck={() => waehle(geplantId, null)}
      oeffne={(id) => waehle(geplantId, id)}
      projekte={projekte}
      zeigeProjekt={zeigeProjekt}
      zeigeLauf={zeigeLauf}
    />
  ) : formular ? (
    <section className="detail">
      <GeplantFormular
        key={formular === "neu" ? "neu" : geplantId}
        vorher={formular === "aendern" ? gewaehlt : null}
        agenten={agenten}
        modelle={modelle}
        projekte={projekte}
        gespeichert={(g) => {
          setFormular(null);
          ladeListe();
          waehle(g.id, null);
        }}
        abbrechen={() => setFormular(null)}
      />
    </section>
  ) : gewaehlt ? (
    <Uebersicht
      key={gewaehlt.id}
      aufgabe={gewaehlt}
      agentName={agenten.find((a) => a.id === gewaehlt.agentId)?.name ?? gewaehlt.agentId}
      modellName={modelle.find((m) => m.id === gewaehlt.modellWahl.modell)?.name ?? (gewaehlt.modellWahl.modell || "automatisch")}
      projekt={projekte.find((p) => p.id === gewaehlt.projektId) ?? null}
      bearbeiten={() => setFormular("aendern")}
      geaendert={ladeListe}
      geloescht={() => {
        ladeListe();
        zeige(null);
      }}
      oeffne={(id) => waehle(gewaehlt.id, id)}
      zeigePostfach={zeigePostfach}
      zeigeProjekt={zeigeProjekt}
    />
  ) : (
    <section className="detail">
      <h2>Geplante Aufgaben</h2>
      <p className="hinweis">
        Ein Agent erledigt einen Prompt nach Zeitplan – einmalig, zur Uhrzeit an bestimmten Tagen oder in festen Abständen. Für kleine, wiederkehrende Arbeiten
        reicht das oft statt eines Workflows. Jede Ausführung ist ein eigener Chat: Das Ergebnis steht hier im Feed der Aufgabe, und du kannst den Lauf öffnen
        und weiterschreiben. Freigaben und Rückfragen warten im Postfach.
      </p>
      <p className="hinweis">Geplante Aufgaben laufen nur, solange die App läuft. Verpasste Zeitpunkte werden nicht nachgeholt.</p>
      {geladen && liste.length === 0 && (
        <div className="knopfreihe">
          <button className="knopf haupt" onClick={() => setFormular("neu")}>
            Erste Aufgabe anlegen
          </button>
        </div>
      )}
    </section>
  );

  return (
    <div className="zweispaltig">
      <aside className="seiten-liste">
        <button
          className="knopf haupt"
          onClick={() => {
            waehle(null, null);
            setFormular("neu");
          }}
        >
          Neue Aufgabe
        </button>
        {geladen && liste.length === 0 && <p className="leer">Noch keine.</p>}
        {liste.map((g) => (
          <button key={g.id} className={g.id === geplantId && formular !== "neu" ? "listen-eintrag aktiv" : "listen-eintrag"} onClick={() => zeige(g.id)}>
            <span className="geplant-eintrag">
              <span className="chat-titel">{g.name}</span>
              <span className="geplant-eintrag-plan">{g.aktiv ? zeitplanText(g.zeitplan) : "pausiert"}</span>
            </span>
            {g.letzterLauf?.stand === "laeuft" && <span className="kreisel klein" title="Ein Lauf arbeitet" />}
            {g.letzterLauf?.stand === "wartet" && <span className="roter-punkt" title="Ein Lauf wartet auf dich im Postfach" />}
            {g.letzterLauf?.stand === "fehler" && <span className="fehler-punkt" title="Der letzte Lauf ist fehlgeschlagen" />}
            {g.hinweis && <span className="status-marke wartet" title={g.hinweis}>!</span>}
          </button>
        ))}
      </aside>
      <div className="geplant-rechts">
        {fehler && (
          <div className="fehlerleiste" onClick={() => setFehler(null)}>
            {fehler}
          </div>
        )}
        {rechts}
      </div>
    </div>
  );
}

interface UebersichtEigenschaften {
  aufgabe: GeplanteAufgabe;
  agentName: string;
  modellName: string;
  projekt: Projekt | null;
  bearbeiten: () => void;
  geaendert: () => void;
  geloescht: () => void;
  oeffne: (laufId: string) => void;
  zeigePostfach: () => void;
  zeigeProjekt: (id: string) => void;
}

/** Die gewählte Aufgabe: Kopf mit Knöpfen, Zeitplan und Prompt, darunter der Feed ihrer Läufe */
function Uebersicht({ aufgabe: g, agentName, modellName, projekt, bearbeiten, geaendert, geloescht, oeffne, zeigePostfach, zeigeProjekt }: UebersichtEigenschaften) {
  const [laeufe, setLaeufe] = useState<GeplanterLauf[]>([]);
  const [anzahl, setAnzahl] = useState(schritt);
  const [fehler, setFehler] = useState<string | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);

  const ladeLaeufe = useCallback(() => {
    api.holeGeplanteLaeufe(g.id, anzahl).then(setLaeufe).catch((e: Error) => setFehler(e.message));
  }, [g.id, anzahl]);
  useEffect(ladeLaeufe, [ladeLaeufe]);
  const ladeGebuendelt = useGebuendelt(ladeLaeufe, 500);
  useUebersicht("geplant", (ereignis) => {
    if (!ereignis || ereignis.bereich !== "geplant" || !ereignis.id || ereignis.id === g.id) ladeGebuendelt();
  });

  async function tue(aktion: () => Promise<unknown>) {
    setFehler(null);
    setBeschaeftigt(true);
    try {
      await aktion();
      geaendert();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  async function loesche() {
    const mehr = g.anzahlLaeufe > 0 ? ` Mit ihr gehen ${g.anzahlLaeufe} Lauf/Läufe samt Verlauf verloren.` : "";
    if (!confirm(`Geplante Aufgabe „${g.name}“ löschen?${mehr}`)) return;
    await tue(() => api.loescheGeplante(g.id));
    geloescht();
  }

  async function loescheLauf(lauf: GeplanterLauf) {
    if (!confirm(`Lauf von ${zeitText(lauf.gestartetAm)} löschen?`)) return;
    await tue(() => api.loescheGeplantenLauf(lauf.aufgabeId));
    ladeLaeufe();
  }

  const laeuftNoch = g.letzterLauf?.stand === "laeuft" || g.letzterLauf?.stand === "wartet";

  return (
    <section className="detail breit geplant-uebersicht">
      <div className="server-kopf">
        <h2>{g.name}</h2>
        <div className="knopfreihe">
          <button
            className="knopf haupt"
            disabled={beschaeftigt || laeuftNoch}
            title={laeuftNoch ? "Der letzte Lauf arbeitet noch oder wartet auf dich" : "Jetzt einen Lauf starten – auch wenn die Aufgabe pausiert ist"}
            onClick={() => void tue(() => api.fuehreGeplanteAus(g.id))}
          >
            <Zeichen name="start" groesse={12} /> Jetzt ausführen
          </button>
          <button className="knopf" onClick={bearbeiten} disabled={beschaeftigt}>
            Bearbeiten
          </button>
          <button className="knopf" onClick={() => void tue(() => api.setzeGeplanteAktiv(g.id, !g.aktiv))} disabled={beschaeftigt}>
            {g.aktiv ? "Pausieren" : "Aktivieren"}
          </button>
          <button className="knopf" onClick={() => void loesche()} disabled={beschaeftigt}>
            Löschen
          </button>
        </div>
      </div>
      {fehler && <div className="fehlerleiste">{fehler}</div>}
      {g.hinweis && <div className="warnleiste-klein">{g.hinweis}</div>}

      <dl className="geplant-angaben">
        <dt>Zeitplan</dt>
        <dd>
          {zeitplanText(g.zeitplan)}
          {!g.aktiv && <span className="status-marke">pausiert</span>}
        </dd>
        <dt>Nächster Lauf</dt>
        <dd>{g.naechsteAusfuehrung ? zeitText(g.naechsteAusfuehrung) : "–"}</dd>
        <dt>Agent</dt>
        <dd>
          {agentName} · {modellName}
        </dd>
        {g.projektId && (
          <>
            <dt>Projekt</dt>
            <dd>
              {projekt ? (
                <button className="karten-chat" onClick={() => zeigeProjekt(projekt.id)}>
                  {projekt.name}
                </button>
              ) : (
                "gibt es nicht mehr – Läufe arbeiten ohne Projekt"
              )}
            </dd>
          </>
        )}
        {g.letzterLauf && (
          <>
            <dt>Letzter Lauf</dt>
            <dd>
              {zeitText(g.letzterLauf.gestartetAm)} <span className={`lauf-status ${standKlasse[g.letzterLauf.stand]}`}>{standText[g.letzterLauf.stand]}</span>
            </dd>
          </>
        )}
      </dl>

      <details className="geplant-prompt">
        <summary>Prompt</summary>
        <div className="antwort">
          <Markdown text={g.prompt} />
        </div>
      </details>

      <h3>Ausgaben</h3>
      {laeufe.length === 0 && <p className="leer">Noch keine Läufe. „Jetzt ausführen“ startet einen sofort.</p>}
      {laeufe.map((lauf) => (
        <LaufKarte key={lauf.aufgabeId} lauf={lauf} oeffnen={() => oeffne(lauf.aufgabeId)} loeschen={() => void loescheLauf(lauf)} zumPostfach={zeigePostfach} />
      ))}
      {laeufe.length === anzahl && g.anzahlLaeufe > anzahl && (
        <button className="knopf" onClick={() => setAnzahl(anzahl + schritt)}>
          Ältere zeigen ({g.anzahlLaeufe - anzahl})
        </button>
      )}
    </section>
  );
}
