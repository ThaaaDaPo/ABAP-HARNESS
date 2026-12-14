// Auswahl einer Tool-Regel, farbig nach Regel. Mit „standard“ gibt es zusätzlich „Standard (…)“ – dann
// gilt die Standardregel des Servers.
import type { ToolRegel } from "../../../gemeinsam/typen.ts";
import { alleRegeln, regelErklaerung, regelTexte } from "./regeln.ts";

interface Eigenschaften {
  wert: ToolRegel | "standard";
  aendere: (regel: ToolRegel | "standard") => void;
  /** Gesetzt = Option „Standard“ anbieten, mit dieser Regel als Text */
  standard?: ToolRegel;
  deaktiviert?: boolean;
  titel?: string;
}

export function RegelWahl({ wert, aendere, standard, deaktiviert, titel }: Eigenschaften) {
  return (
    <select
      className={`regel-wahl regel-${wert}`}
      value={wert}
      onChange={(e) => aendere(e.target.value as ToolRegel | "standard")}
      onClick={(e) => e.stopPropagation()}
      disabled={deaktiviert}
      title={titel ?? (wert === "standard" ? undefined : regelErklaerung[wert])}
    >
      {standard && <option value="standard">Standard ({regelTexte[standard]})</option>}
      {alleRegeln.map((regel) => (
        <option key={regel} value={regel}>
          {regelTexte[regel]}
        </option>
      ))}
    </select>
  );
}
