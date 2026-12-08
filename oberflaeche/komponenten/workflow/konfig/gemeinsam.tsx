// Was Agent und Orchestrator gemeinsam konfigurieren: die Form des Ergebnisses und die Stapelverarbeitung.
import { listenQuellen } from "../../../../gemeinsam/workflow/bausteine.ts";
import type { ErgebnisForm, KnotenVon, Stapel } from "../../../../gemeinsam/workflow/typen.ts";
import { useBuilder } from "../BuilderKontext.tsx";
import { SchemaEditor } from "../eingaben/SchemaEditor.tsx";

export function ErgebnisKonfig({ ergebnis, setze }: { ergebnis: ErgebnisForm; setze: (e: ErgebnisForm) => void }) {
  return (
    <fieldset className="feld">
      <legend className="feld-titel">Ergebnis</legend>
      <label className="haken-zeile">
        <input type="radio" checked={ergebnis.art === "text"} onChange={() => setze({ art: "text" })} /> Freier Text (z. B. Bericht, Antwort)
      </label>
      <label className="haken-zeile">
        <input
          type="radio"
          checked={ergebnis.art === "struktur"}
          onChange={() => setze({ art: "struktur", felder: [{ name: "ergebnis", titel: "Ergebnis", typ: "text", pflicht: true }] })}
        />{" "}
        Strukturiert – feste Felder, z. B. für Tabellen und Listen
      </label>
      {ergebnis.art === "struktur" && (
        <>
          <span className="hinweis">Die KI meldet genau diese Felder über das Tool ergebnis_melden; die Plattform prüft die Form (nicht, ob der Inhalt stimmt).</span>
          <SchemaEditor felder={ergebnis.felder} setze={(felder) => setze({ art: "struktur", felder })} />
        </>
      )}
    </fieldset>
  );
}

export function StapelKonfig({ knoten, setze }: { knoten: KnotenVon<"agent"> | KnotenVon<"orchestrator">; setze: (s: Stapel | null) => void }) {
  const { definition } = useBuilder();
  const stapel = knoten.konfiguration.stapel;
  const quellen = listenQuellen(definition, knoten.id);
  const schluessel = (q: { quelle: string; feld: string }) => `${q.quelle}|${q.feld}`;
  return (
    <fieldset className="feld">
      <legend className="feld-titel">Ausführung</legend>
      <label className="haken-zeile">
        <input type="radio" checked={!stapel} onChange={() => setze(null)} /> Einmal
      </label>
      <label className="haken-zeile">
        <input type="radio" checked={!!stapel} onChange={() => setze({ quelle: quellen[0]?.quelle ?? "", feld: quellen[0]?.feld ?? "", parallel: 3 })} /> Für jedes Element einer
        Liste (Stapel)
      </label>
      {stapel && (
        <>
          {quellen.length === 0 ? (
            <span className="warnleiste-klein">
              Vor diesem Baustein liefert noch keiner eine Liste. Ein Agent davor braucht ein strukturiertes Ergebnis mit einem Listen-Feld (z. B. „tickets“).
            </span>
          ) : (
            <label>
              Liste
              <select
                value={schluessel(stapel)}
                onChange={(e) => {
                  const [quelle, feld] = e.target.value.split("|");
                  setze({ ...stapel, quelle, feld });
                }}
              >
                {!quellen.some((q) => schluessel(q) === schluessel(stapel)) && <option value={schluessel(stapel)}>– bitte wählen –</option>}
                {quellen.map((q) => (
                  <option key={schluessel(q)} value={schluessel(q)}>
                    {q.titel}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Gleichzeitig höchstens
            <select value={stapel.parallel} onChange={(e) => setze({ ...stapel, parallel: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <span className="hinweis">
            Jedes Element läuft als eigene Teilausführung und sieht nur sein Element. Wartet eine auf eine Freigabe, laufen die anderen weiter. Das Ergebnis ist eine Liste
            – je Element ein Eintrag, Fehler stehen im Feld „fehler“.
          </span>
        </>
      )}
    </fieldset>
  );
}
