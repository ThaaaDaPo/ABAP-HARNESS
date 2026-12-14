// Warum der Eintrag da ist: was der Agent zuletzt geschrieben oder gedacht hat (als Zitat, lange Texte
// aufklappbar) und darunter zugeklappt der Auftrag, an dem er arbeitet, mit den Tools, die er davor benutzt hat.
import { useState } from "react";
import type { PostfachKontext } from "../../../gemeinsam/typen.ts";
import { Zeichen } from "../Zeichen.tsx";

export function Anlass({ text }: { text: string }) {
  const [ganz, setGanz] = useState(false);
  return (
    <blockquote className={`pf-anlass${ganz ? " ganz" : ""}`} onClick={() => setGanz(!ganz)} title={ganz ? undefined : "Ganz zeigen"}>
      {text}
    </blockquote>
  );
}

export function AuftragUndVorher({ kontext }: { kontext: PostfachKontext }) {
  const [offen, setOffen] = useState(false);
  if (!kontext.auftrag && kontext.vorher.length === 0) return null;
  return (
    <div className="pf-kontext">
      <button className="pf-kontext-knopf" onClick={() => setOffen(!offen)} aria-expanded={offen}>
        <Zeichen name={offen ? "runter" : "pfeil"} groesse={12} />
        Kontext
      </button>
      {offen && (
        <div className="pf-kontext-inhalt">
          {kontext.auftrag && (
            <div>
              <div className="pf-label">Auftrag</div>
              <div className="pf-auftrag">{kontext.auftrag}</div>
            </div>
          )}
          {kontext.vorher.length > 0 && (
            <div>
              <div className="pf-label">Davor</div>
              <div className="pf-vorher">
                {kontext.vorher.map((v, i) => (
                  <span key={i} className={`pf-vorher-tool${v.ok === false ? " fehler" : ""}`} title={v.ok === false ? "fehlgeschlagen" : undefined}>
                    {v.tool}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
