// Alle geplanten Aufgaben mittig untereinander (seit 2026-12-13 ohne Seitenleiste). Je Zeile Name, Zeitplan,
// Agent und nächster Lauf; rechts, was Aufmerksamkeit braucht: ein Lauf arbeitet (Kreisel), wartet auf dich,
// ein Hinweis („!“) und der rote Punkt mit der Zahl neuer Ausgaben – beendete Läufe, die du noch nicht angesehen hast.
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
      <div className="server-kopf">
        <h2>Geplante Aufgaben</h2>
        <button className="knopf haupt" onClick={neu}>
          <Zeichen name="plus" groesse={12} /> Neue Aufgabe
        </button>
      </div>
      <p className="hinweis">
        Ein Agent erledigt einen Prompt nach Zeitplan. Jede Ausführung ist ein eigener Chat; ein roter Punkt zeigt neue Ausgaben. Freigaben und Rückfragen
        erledigst du im Chat des Laufs oder im Postfach. Läuft nur, solange die App läuft – Verpasstes wird nicht nachgeholt.
      </p>

      {geladen && liste.length === 0 && <p className="leer">Noch keine geplanten Aufgaben.</p>}
      <div className="geplant-zeilen">
        {liste.map((g) => (
          <button key={g.id} className="geplant-zeile" onClick={() => waehle(g.id)}>
            <span className="geplant-zeile-text">
              <span className="geplant-zeile-name">{g.name}</span>
              <span className="geplant-zeile-angaben">
                {g.aktiv ? zeitplanText(g.zeitplan) : "pausiert"} · {agenten.find((a) => a.id === g.agentId)?.name ?? g.agentId}
                {g.naechsteAusfuehrung && ` · nächster Lauf ${zeitText(g.naechsteAusfuehrung)}`}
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
