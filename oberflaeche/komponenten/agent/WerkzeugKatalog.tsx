// Die Leiste rechts auf der Agenten-Seite: hier wird alles zugeordnet, was ein Agent bekommt – Werkzeuge
// (MCP-Server, eingebaute Werkzeuge, Workflows), Skills, Instructions, Agenten. Ein Klick fügt hinzu oder nimmt
// wieder weg; gespeichert wird mit dem Formular. MCP-Server und eingebaute Werkzeuge lassen sich aufklappen:
// Darunter wird jedes Tool an- und ausgeschaltet (aus = Regel „Verbieten“, wirkt sofort). Die Mitte zeigt
// nur, was an ist, mit seiner Freigabe-Regel.
import { useState, type ReactNode } from "react";
import { Zeichen, type ZeichenName } from "../Zeichen.tsx";

export type Kategorie = "werkzeuge" | "skills" | "instructions" | "agenten";

export const kategorieTitel: Record<Kategorie, string> = {
  werkzeuge: "Werkzeuge",
  skills: "Skills",
  instructions: "Instructions",
  agenten: "Agenten",
};

/** Ein Tool unter einem aufklappbaren Eintrag */
export interface KatalogTool {
  name: string;
  beschreibung?: string;
  an: boolean;
  umschalten: () => void;
}

export interface KatalogEintrag {
  kategorie: Kategorie;
  /** Überschrift innerhalb des Reiters, z. B. „MCP-Server“ */
  gruppe: string;
  schluessel: string;
  name: string;
  beschreibung?: string;
  zeichen: ZeichenName;
  zugeordnet: boolean;
  /** Fehlt bei Einträgen, die jeder Agent hat (eingebaute Werkzeuge) – die klappen nur auf */
  umschalten?: () => void;
  /** Tools zum Aufklappen */
  tools?: KatalogTool[];
  /** Kleine Marke hinter dem Namen, z. B. „fehlt“ oder „Orchestrator“ */
  marke?: { text: string; art?: "fehler"; titel?: string };
}

interface Eigenschaften {
  kategorien: Kategorie[];
  kategorie: Kategorie;
  waehle: (kategorie: Kategorie) => void;
  eintraege: KatalogEintrag[];
  /** Erklärung je Gruppe als Tooltip, z. B. warum nur bestimmte Workflows erscheinen */
  gruppenTitel?: Record<string, string>;
  /** Steht im Reiter über der Liste, z. B. die Höchstzahl der Aufträge */
  oben?: Partial<Record<Kategorie, ReactNode>>;
  /** Tools werden gerade umgeschaltet */
  beschaeftigt?: boolean;
  schliessen: () => void;
}

export function WerkzeugKatalog({ kategorien, kategorie, waehle, eintraege, gruppenTitel = {}, oben = {}, beschaeftigt, schliessen }: Eigenschaften) {
  const [suche, setSuche] = useState("");
  // Aufgeklappte Einträge – anfangs alle zu
  const [offen, setOffen] = useState<Set<string>>(new Set());
  const begriff = suche.trim().toLowerCase();
  const passt = (text: string) => text.toLowerCase().includes(begriff);
  // Passt nur ein Tool zur Suche, erscheint sein Eintrag aufgeklappt
  const toolTreffer = (e: KatalogEintrag) => !!begriff && (e.tools ?? []).some((t) => passt(t.name));
  const sichtbar = eintraege.filter((e) => e.kategorie === kategorie && (!begriff || passt(`${e.name} ${e.beschreibung ?? ""}`) || toolTreffer(e)));
  const gruppen = [...new Set(sichtbar.map((e) => e.gruppe))];
  const anzahl = (k: Kategorie) => eintraege.filter((e) => e.kategorie === k && e.zugeordnet && e.umschalten).length;

  function klappe(schluessel: string) {
    setOffen((bisher) => {
      const neu = new Set(bisher);
      if (neu.has(schluessel)) neu.delete(schluessel);
      else neu.add(schluessel);
      return neu;
    });
  }

  function eintrag(e: KatalogEintrag) {
    const tools = e.tools ?? [];
    const aufklappbar = tools.length > 0;
    const istOffen = offen.has(e.schluessel) || toolTreffer(e);
    const an = tools.filter((t) => t.an).length;
    // Feste Einträge klappen beim Klick auf; die übrigen schalten um
    const klick = e.umschalten ?? (() => klappe(e.schluessel));
    return (
      <div key={e.schluessel} className={istOffen ? "hinzu-block offen" : "hinzu-block"}>
        <div className="hinzu-zeile">
          <button
            type="button"
            className={e.zugeordnet ? "hinzu-eintrag an" : "hinzu-eintrag"}
            onClick={klick}
            title={e.umschalten ? (e.zugeordnet ? "Entfernen" : "Hinzufügen") : istOffen ? "Zuklappen" : "Aufklappen"}
          >
            <span className="zuordnung-symbol">
              <Zeichen name={e.zeichen} groesse={15} />
            </span>
            <span className="hinzu-text">
              <span className="hinzu-name">
                {e.name}
                {e.marke && (
                  <span className={e.marke.art ? `marke ${e.marke.art}` : "marke"} title={e.marke.titel}>
                    {e.marke.text}
                  </span>
                )}
              </span>
              {(aufklappbar || e.beschreibung) && (
                <span className="hinzu-beschreibung">{aufklappbar ? `${an} von ${tools.length} Tools an` : e.beschreibung}</span>
              )}
            </span>
            {e.umschalten && (
              <span className="hinzu-haken">
                <Zeichen name={e.zugeordnet ? "haken" : "plus"} groesse={14} />
              </span>
            )}
          </button>
          {aufklappbar && (
            <button type="button" className="knopf-symbol hinzu-auf" onClick={() => klappe(e.schluessel)} title={istOffen ? "Zuklappen" : "Tools zeigen"}>
              <Zeichen name={istOffen ? "hoch" : "runter"} groesse={14} />
            </button>
          )}
        </div>
        {istOffen && aufklappbar && (
          <div className="hinzu-tools">
            {tools
              .filter((t) => !begriff || !toolTreffer(e) || passt(t.name))
              .map((t) => (
                <label key={t.name} className={t.an ? "hinzu-tool an" : "hinzu-tool"} title={t.beschreibung}>
                  <input type="checkbox" checked={t.an} onChange={t.umschalten} disabled={beschaeftigt || !e.zugeordnet} />
                  <span className="hinzu-tool-name">{t.name}</span>
                </label>
              ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <aside className="hinzu-leiste" aria-label="Hinzufügen">
      <header className="hinzu-kopf">
        <span>Hinzufügen</span>
        <span className="leiste-luecke" />
        <button type="button" className="knopf-symbol" onClick={schliessen} title="Leiste schließen">
          <Zeichen name="kreuz" groesse={15} />
        </button>
      </header>

      <div className="hinzu-reiter" role="tablist">
        {kategorien.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={k === kategorie} className={k === kategorie ? "aktiv" : ""} onClick={() => waehle(k)}>
            {kategorieTitel[k]}
            {anzahl(k) > 0 && <span className="hinzu-zahl">{anzahl(k)}</span>}
          </button>
        ))}
      </div>

      <label className="hinzu-suche">
        <Zeichen name="suche" groesse={14} />
        <input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Suchen" />
      </label>

      <div className="hinzu-liste">
        {oben[kategorie]}
        {sichtbar.length === 0 && <p className="leer">{begriff ? "Nichts gefunden." : "Nichts vorhanden."}</p>}
        {gruppen.map((gruppe) => (
          <div key={gruppe} className="hinzu-gruppe">
            {gruppen.length > 1 || gruppenTitel[gruppe] ? (
              <div className="hinzu-gruppe-titel" title={gruppenTitel[gruppe]}>
                {gruppe}
              </div>
            ) : null}
            {sichtbar.filter((e) => e.gruppe === gruppe).map(eintrag)}
          </div>
        ))}
      </div>
    </aside>
  );
}
