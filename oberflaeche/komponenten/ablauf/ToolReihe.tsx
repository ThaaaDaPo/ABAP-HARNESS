// Tool-Aufrufe eines Agenten als Reihe kleiner Marken: Name, Status und – wenn eine Freigabe nötig war –
// wie entschieden wurde. Ein Klick zeigt Argumente (lesbar wie im Postfach) und Ergebnis darunter.
import { useState } from "react";
import type { AblaufKnoten } from "../../../gemeinsam/ablauf.ts";
import { ArgumenteAnzeige, ergebnisLesbar } from "../ArgumenteAnzeige.tsx";
import { dauerText } from "../workflow/texte.ts";
import { freigabeText, statusText, statusZeichen } from "./texte.ts";

export function ToolReihe({ tools }: { tools: AblaufKnoten[] }) {
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const tool = tools.find((t) => t.id === gewaehlt);
  return (
    <div className="tool-reihe">
      <div className="tool-marken">
        {tools.map((t) => (
          <button
            key={t.id}
            className={`tool-marke ${t.status}${t.id === gewaehlt ? " gewaehlt" : ""}`}
            onClick={() => setGewaehlt(t.id === gewaehlt ? null : t.id)}
            title={`${statusText[t.status]}${t.freigabe ? ` · ${freigabeText[t.freigabe]}` : ""}`}
          >
            <span className="tool-zeichen">{statusZeichen[t.status]}</span>
            {t.titel || "Tool"}
            {t.freigabe && <span className={`tool-freigabe ${t.freigabe}`}>{freigabeText[t.freigabe]}</span>}
          </button>
        ))}
      </div>
      {tool && (
        <div className="tool-marke-details">
          <div className="hinweis">
            {tool.titel} · {statusText[tool.status]}
            {tool.freigabe ? ` · ${freigabeText[tool.freigabe]}` : ""}
            {tool.gestartetAm ? ` · ${dauerText(tool.gestartetAm, tool.beendetAm ?? null)}` : ""}
          </div>
          {tool.argumente !== undefined && tool.argumente !== null && (
            <>
              <div className="tool-ueberschrift">Argumente</div>
              <ArgumenteAnzeige argumente={tool.argumente} />
            </>
          )}
          {tool.ergebnis && (
            <>
              <div className="tool-ueberschrift">Ergebnis</div>
              <pre>{ergebnisLesbar(tool.ergebnis)}</pre>
            </>
          )}
        </div>
      )}
    </div>
  );
}
