// Auswahl einer Tool-Regel, farbig nach Regel. Mit „standard“ gibt es zusätzlich „Standard (…)“ – dann
// gilt die Standardregel des Servers. Auf der Agenten-Seite ohne „Verbieten“: Ausschalten geht dort über die
// Leiste rechts.
import type { ToolRegel } from "../../../gemeinsam/typen.ts";
import { alleRegeln, regelErklaerung, regelTexte } from "./regeln.ts";

interface Eigenschaften {
  wert: ToolRegel | "standard";
  aendere: (regel: ToolRegel | "standard") => void;
  /** Gesetzt = Option „Standard“ anbieten, mit dieser Regel als Text */
  standard?: ToolRegel;
  deaktiviert?: boolean;
  titel?: string;
  /** „Verbieten“ nur anbieten, wenn es gerade gilt */
  ohneVerbieten?: boolean;
}

export function RegelWahl({ wert, aendere, standard, deaktiviert, titel, ohneVerbieten }: Eigenschaften) {
  const regeln = ohneVerbieten && wert !== "verbieten" ? alleRegeln.filter((r) => r !== "verbieten") : alleRegeln;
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
      {regeln.map((regel) => (
        <option key={regel} value={regel}>
          {regelTexte[regel]}
        </option>
      ))}
    </select>
  );
}
