// Unter dem Eingabefeld (E-111): Modell, Thinking Effort als Schieberegler und Context Window als
// Umschalter. Angeboten wird nur, was das Modell kann – ohne Denkstufen kein Regler, ohne langen
// Kontext kein Umschalter. Steht der Chat auf dem Standard des Agenten, gelten dessen Werte; wer den
// Regler bewegt, legt das Modell des Agenten für diesen Chat fest (E-51: gilt ab der nächsten Nachricht).
import type { Agent, ModellInfo, ModellWahl as Wahl } from "../../../gemeinsam/typen.ts";
import { Zeichen } from "../Zeichen.tsx";

/** Die Stufen kommen vom SDK auf Englisch. */
export const denkStufenText: Record<string, string> = {
  none: "aus",
  minimal: "minimal",
  low: "niedrig",
  medium: "mittel",
  high: "hoch",
  xhigh: "sehr hoch",
};

/** 128000 → „128k“, 1000000 → „1M“ */
export function kontextKurz(tokens: number | null): string {
  if (!tokens) return "?";
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toLocaleString("de-DE", { maximumFractionDigits: 1 })}M`;
  return `${Math.round(tokens / 1000)}k`;
}

interface Eigenschaften {
  modelle: ModellInfo[];
  wahl: Wahl;
  agent: Agent | undefined;
  aendere: (wahl: Wahl) => void;
  agentArbeitet: boolean;
}

export function ModellLeiste({ modelle, wahl, agent, aendere, agentArbeitet }: Eigenschaften) {
  // Ohne eigene Wahl gilt, was beim Agenten eingestellt ist
  const gilt: Wahl = wahl.modell ? wahl : (agent?.modellWahl ?? { modell: "", denkaufwand: "", kontext: "standard" });
  const modell = modelle.find((m) => m.id === gilt.modell) ?? null;
  const agentModell = modelle.find((m) => m.id === agent?.modellWahl.modell);
  const hinweis = agentArbeitet ? " – gilt ab der nächsten Nachricht" : "";

  function waehleModell(id: string) {
    if (!id) return aendere({ modell: "", denkaufwand: "", kontext: "standard" });
    const neu = modelle.find((m) => m.id === id);
    // Feineinstellungen passen nur zum alten Modell – was das neue nicht kann, fällt weg
    aendere({
      modell: id,
      denkaufwand: neu && neu.denkStufen.includes(gilt.denkaufwand) ? gilt.denkaufwand : "",
      kontext: neu?.langerKontext ? gilt.kontext : "standard",
    });
  }

  /** Regler und Umschalter legen immer ein Modell fest – sonst gälte die Änderung nicht */
  const setze = (teil: Partial<Wahl>) => modell && aendere({ ...gilt, modell: modell.id, ...teil });

  const stufen = modell?.denkStufen ?? [];
  const stufe = gilt.denkaufwand || modell?.standardDenkStufe || stufen[0] || "";
  const stelle = Math.max(0, stufen.indexOf(stufe));

  return (
    <div className="modell-leiste">
      <label className="leiste-wahl" title={`Modell für diesen Chat${hinweis}`}>
        <select value={wahl.modell} onChange={(e) => waehleModell(e.target.value)}>
          <option value="">{agentModell ? `${agentModell.name} (Agent)` : "Automatisch (Agent)"}</option>
          {modelle.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
              {m.multiplikator !== null ? ` · ${m.multiplikator}×` : ""}
            </option>
          ))}
        </select>
        <Zeichen name="pfeil" groesse={11} />
      </label>

      {modell && stufen.length > 1 && (
        <label className="leiste-regler" title={`Thinking Effort: ${denkStufenText[stufe] ?? stufe}${hinweis}`}>
          <Zeichen name="denken" groesse={13} />
          <input
            type="range"
            min={0}
            max={stufen.length - 1}
            step={1}
            value={stelle}
            onChange={(e) => setze({ denkaufwand: stufen[Number(e.target.value)] })}
            aria-label="Thinking Effort"
            style={{ ["--anteil" as string]: String(stelle / (stufen.length - 1)) }}
          />
          <span className="regler-wert">{denkStufenText[stufe] ?? stufe}</span>
        </label>
      )}

      {modell?.langerKontext ? (
        <div className="leiste-umschalter" role="radiogroup" aria-label="Context Window" title={`Context Window${hinweis}`}>
          {(["standard", "lang"] as const).map((k) => (
            <button key={k} role="radio" aria-checked={gilt.kontext === k} className={gilt.kontext === k ? "an" : ""} onClick={() => setze({ kontext: k })}>
              {kontextKurz(k === "lang" ? modell.kontextLang : modell.kontextStandard)}
            </button>
          ))}
        </div>
      ) : (
        modell?.kontextStandard && (
          <span className="leiste-info" title="Context Window – bei diesem Modell nicht einstellbar">
            {kontextKurz(modell.kontextStandard)}
          </span>
        )
      )}
    </div>
  );
}
