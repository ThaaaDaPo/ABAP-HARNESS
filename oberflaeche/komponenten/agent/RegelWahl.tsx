// Auswahl einer Tool-Regel, farbig nach Regel. Mit `standard` gibt es zusätzlich den Eintrag „standard“ –
// dann gilt die Standardregel des Servers (bzw. im Hintergrund die des Chats). Auf der Agenten-Seite ohne
// „Verbieten“: Ausschalten geht dort über die Leiste rechts.
import type { ToolRegel } from "../../../gemeinsam/typen.ts";
import { alleRegeln, regelErklaerung, regelKurz, regelTexte } from "./regeln.ts";

interface Eigenschaften {
  wert: ToolRegel | "standard";
  aendere: (regel: ToolRegel | "standard") => void;
  /** Gesetzt = Eintrag „standard“ anbieten, mit diesem Text, z. B. „Standard (Erlauben)“ oder „Wie im Chat“ */
  standard?: string;
  deaktiviert?: boolean;
  titel?: string;
  /** „Verbieten“ nur anbieten, wenn es gerade gilt */
  ohneVerbieten?: boolean;
}

/** Text für den Eintrag „standard“: was dann gilt */
export const standardText = (regel: ToolRegel) => `Standard (${regelKurz[regel]})`;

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
      {standard && <option value="standard">{standard}</option>}
      {regeln.map((regel) => (
        <option key={regel} value={regel}>
          {regelTexte[regel]}
        </option>
      ))}
    </select>
  );
}
