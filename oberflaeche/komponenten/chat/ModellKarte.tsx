// Karte neben der Modellauswahl: was das markierte Modell kostet – AI-Credits je 1 Mio. Tokens für
// Eingabe, Ausgabe und Cache, wie Copilot sie nennt. Hat das Modell einen langen Context Window mit
// eigenen Preisen, stehen sie in einer zweiten Spalte.
import type { ModellInfo, ModellPreise } from "../../../gemeinsam/typen.ts";

/** 128000 → „128k“, 1000000 → „1M“ */
export function kontextKurz(tokens: number | null): string {
  if (!tokens) return "?";
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toLocaleString("de-DE", { maximumFractionDigits: 1 })}M`;
  return `${Math.round(tokens / 1000)}k`;
}

const zeilen: { feld: keyof ModellPreise; text: string }[] = [
  { feld: "eingabe", text: "Input" },
  { feld: "ausgabe", text: "Output" },
  { feld: "cacheLesen", text: "Cache lesen" },
  { feld: "cacheSchreiben", text: "Cache schreiben" },
];

/** 15 → „15,00“, 0,025 → „0,025“ */
function preisText(wert: number | null): string {
  if (wert === null) return "–";
  return wert.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: wert < 1 ? 4 : 2 });
}

export function ModellKarte({ modell }: { modell: ModellInfo | null }) {
  if (!modell) {
    return <div className="leise-text">Copilot wählt das Modell selbst. Die Kosten hängen davon ab, welches es nimmt.</div>;
  }
  const { preise, preiseLang } = modell;
  // Nur Zeilen, zu denen es überhaupt eine Angabe gibt
  const sichtbar = zeilen.filter((z) => preise?.[z.feld] != null || preiseLang?.[z.feld] != null);
  return (
    <>
      <div className="modell-karte-kopf">{modell.name}</div>
      {preise || preiseLang ? (
        <table className="modell-preise">
          <thead>
            <tr>
              <th>je 1M Tokens</th>
              <th>{preiseLang ? kontextKurz(modell.kontextStandard) : ""}</th>
              {preiseLang && <th>{kontextKurz(modell.kontextLang)}</th>}
            </tr>
          </thead>
          <tbody>
            {sichtbar.map((z) => (
              <tr key={z.feld}>
                <td>{z.text}</td>
                <td>{preisText(preise?.[z.feld] ?? null)}</td>
                {preiseLang && <td>{preisText(preiseLang[z.feld])}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="leise-text">Copilot nennt für dieses Modell keine Preise.</div>
      )}
      <div className="leise-text">
        {preise || preiseLang ? "AI-Credits" : ""}
        {modell.multiplikator !== null && `${preise || preiseLang ? " · " : ""}Kostenfaktor ${modell.multiplikator.toLocaleString("de-DE")}×`}
      </div>
    </>
  );
}
