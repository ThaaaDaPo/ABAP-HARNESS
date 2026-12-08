// Felder eines strukturierten Ergebnisses bearbeiten: Name, Bezeichnung, Typ, Pflicht, Beschreibung,
// Auswahlwerte, Listen- und verschachtelte Objektfelder. Daraus entsteht das Tool ergebnis_melden.
import { pruefeSchemaDefinition, typNamen } from "../../../../gemeinsam/workflow/schema.ts";
import type { DatenSchema, DatenTyp, SchemaFeld } from "../../../../gemeinsam/workflow/typen.ts";

/** „beliebig“ bieten wir nicht an – ein Ergebnisfeld soll eine klare Form haben */
const typen = (Object.keys(typNamen) as DatenTyp[]).filter((t) => t !== "beliebig");

interface Eigenschaften {
  felder: SchemaFeld[];
  setze: (felder: SchemaFeld[]) => void;
  tiefe?: number;
}

export function SchemaEditor({ felder, setze, tiefe = 0 }: Eigenschaften) {
  const aendere = (i: number, neu: Partial<SchemaFeld>) => setze(felder.map((f, j) => (j === i ? bereinige({ ...f, ...neu }) : f)));
  const fehler = tiefe === 0 ? pruefeSchemaDefinition(felder, "Ergebnis") : [];
  return (
    <div className="schema-editor" style={{ marginLeft: tiefe > 0 ? 14 : 0 }}>
      {felder.map((feld, i) => (
        <div key={i} className="schema-feld">
          <div className="zeile-klein">
            <input className="code" value={feld.name} placeholder="name" title="Feldname (Buchstaben, Ziffern, _)" onChange={(e) => aendere(i, { name: e.target.value })} />
            <input value={feld.titel ?? ""} placeholder="Bezeichnung" onChange={(e) => aendere(i, { titel: e.target.value || undefined })} />
            <select value={feld.typ} onChange={(e) => aendere(i, { typ: e.target.value as DatenTyp })}>
              {typen.map((t) => (
                <option key={t} value={t}>
                  {typNamen[t]}
                </option>
              ))}
            </select>
            <label className="haken" title="Pflichtfeld">
              <input type="checkbox" checked={feld.pflicht} onChange={(e) => aendere(i, { pflicht: e.target.checked })} /> Pflicht
            </label>
            <button className="knopf-klein" title="Feld entfernen" onClick={() => setze(felder.filter((_, j) => j !== i))}>
              ✕
            </button>
          </div>
          <input className="schema-beschreibung" value={feld.beschreibung ?? ""} placeholder="Beschreibung (liest die KI)" onChange={(e) => aendere(i, { beschreibung: e.target.value || undefined })} />
          <TypDetails schema={feld} setze={(neu) => aendere(i, neu)} tiefe={tiefe} />
        </div>
      ))}
      <button className="knopf-klein" onClick={() => setze([...felder, { name: `feld${felder.length + 1}`, typ: "text", pflicht: true }])}>
        + Feld
      </button>
      {fehler.map((f) => (
        <span key={f} className="fehler-text">
          {f}
        </span>
      ))}
    </div>
  );
}

/** Auswahlwerte, Element einer Liste, Felder eines Objekts */
function TypDetails({ schema, setze, tiefe }: { schema: DatenSchema; setze: (neu: Partial<DatenSchema>) => void; tiefe: number }) {
  if (schema.typ === "auswahl") {
    return (
      <input
        placeholder="Erlaubte Werte, mit Komma getrennt (z. B. gruen, gelb, rot)"
        value={(schema.werte ?? []).join(", ")}
        onChange={(e) => setze({ werte: e.target.value.split(",").map((w) => w.trim()).filter(Boolean) })}
      />
    );
  }
  if (schema.typ === "liste") {
    const element = schema.element ?? { typ: "text" as const };
    return (
      <div className="schema-element">
        <div className="zeile-klein">
          <span className="hinweis">Jedes Element:</span>
          <select value={element.typ} onChange={(e) => setze({ element: bereinige({ ...element, typ: e.target.value as DatenTyp }) })}>
            {typen.map((t) => (
              <option key={t} value={t}>
                {typNamen[t]}
              </option>
            ))}
          </select>
        </div>
        {tiefe < 3 && <TypDetails schema={element} setze={(neu) => setze({ element: bereinige({ ...element, ...neu }) })} tiefe={tiefe + 1} />}
      </div>
    );
  }
  if (schema.typ === "objekt" && tiefe < 3) return <SchemaEditor felder={schema.felder ?? []} setze={(felder) => setze({ felder })} tiefe={tiefe + 1} />;
  return null;
}

/** Entfernt Angaben, die zum Typ nicht passen */
function bereinige<T extends DatenSchema>(schema: T): T {
  const kopie = { ...schema };
  if (kopie.typ !== "auswahl") delete kopie.werte;
  if (kopie.typ !== "liste") delete kopie.element;
  if (kopie.typ !== "objekt") delete kopie.felder;
  if (kopie.typ === "objekt" && !kopie.felder) kopie.felder = [];
  return kopie;
}
