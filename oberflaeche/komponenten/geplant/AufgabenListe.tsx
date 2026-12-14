// Alle geplanten Aufgaben mittig untereinander (seit 2026-12-13 ohne Seitenleiste). Je Zeile Name, Zeitplan und
// Agent; rechts, was Aufmerksamkeit braucht – ein Lauf arbeitet (Kreisel), wartet auf dich, ist fehlgeschlagen,
// ein Hinweis („!“) – dann der nächste Lauf und der rote Zähler neuer Ausgaben (beendete, noch nicht angesehene Läufe).
// Erklärungen nur im Tooltip (E-156).
import type { GeplanteAufgabe } from "../../../gemeinsam/geplant.ts";
import type { Agent } from "../../../gemeinsam/typen.ts";
import { Zeichen } from "../Zeichen.tsx";
import { zeitplanText, zeitText } from "./texte.ts";

interface Eigenschaften {
  liste: GeplanteAufgabe[];
  geladen: boolean;
  agenten: Agent[];
  waehle: (id: string) => void;
  neu: () => void;
}

export function AufgabenListe({ liste, geladen, agenten, waehle, neu }: Eigenschaften) {
  return (
    <section className="geplant-mitte">
      <header className="geplant-kopf">
        <h2 title="Ein Agent erledigt einen Prompt nach Zeitplan – nur solange die App läuft, Verpasstes wird nicht nachgeholt">Geplante Aufgaben</h2>
        <button className="knopf klein" onClick={neu}>
          <Zeichen name="plus" groesse={13} /> Neue Aufgabe
        </button>
      </header>

      {geladen && liste.length === 0 && (
        <div className="geplant-leer">
          <Zeichen name="uhr" groesse={22} />
          <span>Keine geplanten Aufgaben</span>
        </div>
      )}

      <div className="geplant-zeilen">
        {liste.map((g) => (
          <button key={g.id} className={g.aktiv ? "geplant-zeile" : "geplant-zeile pausiert"} onClick={() => waehle(g.id)}>
            <span className="geplant-zeile-symbol">
              <Zeichen name={g.aktiv ? "uhr" : "pause"} groesse={14} />
            </span>
            <span className="geplant-zeile-text">
              <span className="geplant-zeile-name">{g.name}</span>
              <span className="geplant-zeile-angaben">
                {zeitplanText(g.zeitplan)} · {agenten.find((a) => a.id === g.agentId)?.name ?? g.agentId}
              </span>
            </span>
            {g.letzterLauf?.stand === "laeuft" && <span className="kreisel klein" title="Ein Lauf arbeitet" />}
            {g.letzterLauf?.stand === "wartet" && (
              <span className="status-marke wartet" title="Eine Freigabe oder Rückfrage wartet – im Chat des Laufs oder im Postfach">
                wartet auf dich
              </span>
            )}
            {g.letzterLauf?.stand === "fehler" && <span className="fehler-punkt" title="Der letzte Lauf ist fehlgeschlagen" />}
            {g.hinweis && (
              <span className="status-marke wartet" title={g.hinweis}>
                !
              </span>
            )}
            <span className="geplant-zeile-zeit" title={g.aktiv ? "Nächster Lauf" : "Startet nicht nach Zeitplan"}>
              {g.aktiv ? (g.naechsteAusfuehrung ? zeitText(g.naechsteAusfuehrung) : "–") : "pausiert"}
            </span>
            {g.neueAusgaben > 0 && (
              <span className="neu-zaehler" title={`${g.neueAusgaben} neue Ausgabe(n), noch nicht angesehen`}>
                {g.neueAusgaben}
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
