// Bausteinkatalog: genau fünf Bausteine. Ziehen auf die Fläche oder anklicken (dann hinter dem
// gewählten Baustein, verbunden). Start gibt es je Workflow nur einmal, Input höchstens einmal.
import { bausteine } from "../../../gemeinsam/workflow/bausteine.ts";
import type { KnotenTyp, WorkflowDefinition } from "../../../gemeinsam/workflow/typen.ts";
import { ziehFormat } from "./leinwand/Leinwand.tsx";

const imKatalog: KnotenTyp[] = ["input", "agent", "orchestrator", "output"];

interface Eigenschaften {
  definition: WorkflowDefinition;
  fuegeHinzu: (typ: KnotenTyp) => void;
}

export function Katalog({ definition, fuegeHinzu }: Eigenschaften) {
  const hatInput = definition.knoten.some((k) => k.typ === "input");
  return (
    <aside className="katalog">
      <div className="listen-titel">Bausteine</div>
      {imKatalog.map((typ) => {
        const gesperrt = typ === "input" && hatInput;
        return (
          <button
            key={typ}
            className={`katalog-eintrag typ-${typ}`}
            draggable={!gesperrt}
            disabled={gesperrt}
            title={gesperrt ? "Es gibt schon einen Input – er kann beliebig viele Felder haben." : `${bausteine[typ].erklaerung}\n\nAuf die Fläche ziehen oder anklicken.`}
            onDragStart={(e) => {
              e.dataTransfer.setData(ziehFormat, typ);
              e.dataTransfer.effectAllowed = "move";
            }}
            onClick={() => fuegeHinzu(typ)}
          >
            <span>{bausteine[typ].titel}</span>
            <span className="katalog-zusatz">{bausteine[typ].erklaerung}</span>
          </button>
        );
      })}
      <p className="hinweis katalog-leer">Der Start ist immer da. Agenten richtest du auf der Agenten-Seite ein – mit ihren Tools, Skills und Regeln.</p>
    </aside>
  );
}
