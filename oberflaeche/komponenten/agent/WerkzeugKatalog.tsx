// Die Leiste rechts auf der Agenten-Seite: alles, was man einem Agenten geben kann, nach Reitern geordnet –
// Werkzeuge (MCP-Server, Workflows, Projekt-Werkzeuge), Skills, Instructions, Agenten. Ein Klick fügt hinzu
// oder nimmt wieder weg; gespeichert wird mit dem Formular.
import { useState } from "react";
import { Zeichen, type ZeichenName } from "../Zeichen.tsx";

export type Kategorie = "werkzeuge" | "skills" | "instructions" | "agenten";

export const kategorieTitel: Record<Kategorie, string> = {
  werkzeuge: "Werkzeuge",
  skills: "Skills",
  instructions: "Instructions",
  agenten: "Agenten",
};

export interface KatalogEintrag {
  kategorie: Kategorie;
  /** Überschrift innerhalb des Reiters, z. B. „MCP-Server“ */
  gruppe: string;
  schluessel: string;
  name: string;
  beschreibung?: string;
  zeichen: ZeichenName;
  zugeordnet: boolean;
  umschalten: () => void;
}

interface Eigenschaften {
  kategorien: Kategorie[];
  kategorie: Kategorie;
  waehle: (kategorie: Kategorie) => void;
  eintraege: KatalogEintrag[];
  /** Erklärung je Gruppe als Tooltip, z. B. warum nur bestimmte Workflows erscheinen */
  gruppenTitel?: Record<string, string>;
  schliessen: () => void;
}

export function WerkzeugKatalog({ kategorien, kategorie, waehle, eintraege, gruppenTitel = {}, schliessen }: Eigenschaften) {
  const [suche, setSuche] = useState("");
  const begriff = suche.trim().toLowerCase();
  const sichtbar = eintraege.filter(
    (e) => e.kategorie === kategorie && (!begriff || `${e.name} ${e.beschreibung ?? ""}`.toLowerCase().includes(begriff)),
  );
  const gruppen = [...new Set(sichtbar.map((e) => e.gruppe))];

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
          </button>
        ))}
      </div>

      <label className="hinzu-suche">
        <Zeichen name="suche" groesse={14} />
        <input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Suchen" />
      </label>

      <div className="hinzu-liste">
        {sichtbar.length === 0 && <p className="leer">{begriff ? "Nichts gefunden." : "Nichts vorhanden."}</p>}
        {gruppen.map((gruppe) => (
          <div key={gruppe} className="hinzu-gruppe">
            {gruppen.length > 1 || gruppenTitel[gruppe] ? (
              <div className="hinzu-gruppe-titel" title={gruppenTitel[gruppe]}>
                {gruppe}
              </div>
            ) : null}
            {sichtbar
              .filter((e) => e.gruppe === gruppe)
              .map((e) => (
                <button
                  key={e.schluessel}
                  type="button"
                  className={e.zugeordnet ? "hinzu-eintrag an" : "hinzu-eintrag"}
                  onClick={e.umschalten}
                  title={e.zugeordnet ? "Entfernen" : "Hinzufügen"}
                >
                  <span className="zuordnung-symbol">
                    <Zeichen name={e.zeichen} groesse={15} />
                  </span>
                  <span className="hinzu-text">
                    <span className="hinzu-name">{e.name}</span>
                    {e.beschreibung && <span className="hinzu-beschreibung">{e.beschreibung}</span>}
                  </span>
                  <span className="hinzu-haken">
                    <Zeichen name={e.zugeordnet ? "haken" : "plus"} groesse={14} />
                  </span>
                </button>
              ))}
          </div>
        ))}
      </div>
    </aside>
  );
}
