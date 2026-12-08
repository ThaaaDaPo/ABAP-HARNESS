// In der Lauf-Ansicht unter einer Zeile des Ablauf-Baums: offene Freigaben und Rückfragen dieses Agenten
// zum direkten Entscheiden und – aufklappbar – was das Protokoll zur Zeile weiß (Eingabe, Ergebnis,
// Antworten der KI für die Fehleranalyse).
import type { PostfachEintrag } from "../../../gemeinsam/typen.ts";
import type { LaufSchritt } from "../../../gemeinsam/workflow/typen.ts";
import * as api from "../../api.ts";
import { PostfachKarte } from "../PostfachKarte.tsx";
import { alsAnzeige, fehlerArtText } from "./texte.ts";

export type Handle = (aktion: () => Promise<unknown>, eintragNr?: number | null) => void;

interface Eigenschaften {
  schritt: LaufSchritt;
  /** Offene Einträge dieses Agenten */
  offene: PostfachEintrag[];
  beschaeftigt: number | null;
  handle: Handle;
}

export function SchrittDetails({ schritt, offene, beschaeftigt, handle }: Eigenschaften) {
  const zeigen = schritt.eingabe !== null || schritt.ergebnis !== null || schritt.roh !== null;
  return (
    <>
      {offene.map((eintrag) => (
        <PostfachKarte
          key={eintrag.nr}
          eintrag={eintrag}
          beschaeftigt={beschaeftigt === eintrag.nr}
          aktionen={{
            freigeben: () => handle(() => api.freigeben(eintrag.nr), eintrag.nr),
            verwerfen: () => handle(() => api.verwerfen(eintrag.nr), eintrag.nr),
            zurKenntnis: () => handle(() => api.zurKenntnis(eintrag.nr), eintrag.nr),
            antworten: (text) => handle(() => api.antworten(eintrag.nr, text), eintrag.nr),
          }}
        />
      ))}
      {zeigen && (
        <details className="lauf-details">
          <summary className="hinweis">
            Protokoll
            {schritt.fehlerArt && schritt.status !== "fertig" ? ` · ${fehlerArtText(schritt.fehlerArt)}` : ""}
            {schritt.versuche > 1 ? ` · ${schritt.versuche} Anläufe` : ""}
          </summary>
          {schritt.eingabe !== null && (
            <details>
              <summary className="hinweis">Eingabe</summary>
              <pre>{alsAnzeige(schritt.eingabe)}</pre>
            </details>
          )}
          {schritt.ergebnis !== null && (
            <details>
              <summary className="hinweis">Ergebnis</summary>
              <pre>{alsAnzeige(schritt.ergebnis)}</pre>
            </details>
          )}
          {schritt.roh !== null && (
            <details>
              <summary className="hinweis">Antworten der KI (roh)</summary>
              <pre>{alsAnzeige(schritt.roh)}</pre>
            </details>
          )}
        </details>
      )}
    </>
  );
}
