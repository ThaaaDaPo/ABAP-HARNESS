// Die Argumente eines Tool-Aufrufs, lesbar: oben eine Zeile, was passiert (z. B. „ABAP-124 → In Arbeit“),
// darunter kurze Felder als Tabelle und lange Texte als Vorschau – Markdown, gereinigtes HTML (Confluence)
// oder unverändert (Quelltext). „Als JSON“ zeigt genau, was ausgeführt wird. Gebraucht im Postfach, in der
// Vorschlagskarte, in den Tool-Karten im Chat und im Ablauf-Baum.
import { useMemo, useState } from "react";
import { stelleDar, type Feld } from "../../gemeinsam/argumente-darstellung.ts";
import { Markdown, reinigeHtml } from "./Markdown.tsx";

function Vorschau({ feld }: { feld: Feld }) {
  if (feld.art === "markdown") return <div className="argument-vorschau"><Markdown text={feld.wert} /></div>;
  if (feld.art === "html") return <div className="argument-vorschau markdown" dangerouslySetInnerHTML={{ __html: reinigeHtml(feld.wert) }} />;
  return <pre>{feld.wert}</pre>;
}

/**
 * Ergebnis eines Tools: Viele MCP-Server antworten mit JSON in einer Zeile – das wird eingerückt,
 * alles andere bleibt, wie es ist.
 */
export function ergebnisLesbar(ergebnis: string): string {
  const text = ergebnis.trim();
  if (!text.startsWith("{") && !text.startsWith("[")) return ergebnis;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return ergebnis;
  }
}

/** `ohneKurzfassung`: wenn die Kurzfassung schon woanders steht (Kopfzeile der Tool-Karte) */
export function ArgumenteAnzeige({ argumente, ohneKurzfassung }: { argumente: unknown; ohneKurzfassung?: boolean }) {
  const [alsJson, setAlsJson] = useState(false);
  const { kurzfassung, felder } = useMemo(() => stelleDar(argumente), [argumente]);
  const kurz = felder.filter((f) => f.art === "kurz");
  const lang = felder.filter((f) => f.art !== "kurz");

  return (
    <div className="argumente">
      {kurzfassung && !ohneKurzfassung && <div className="argument-kurzfassung">{kurzfassung}</div>}
      {alsJson ? (
        <pre>{JSON.stringify(argumente, null, 2)}</pre>
      ) : (
        <>
          {kurz.length > 0 && (
            <table className="argument-tabelle">
              <tbody>
                {kurz.map((f) => (
                  <tr key={f.name}>
                    <th>{f.name}</th>
                    <td>{f.wert}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {lang.map((f) => (
            <div key={f.name} className="argument-lang">
              {f.name && <div className="argument-name">{f.name}</div>}
              <Vorschau feld={f} />
            </div>
          ))}
        </>
      )}
      {felder.length > 0 && (
        <button className="knopf-klein" onClick={() => setAlsJson(!alsJson)} title="Genau die Argumente, mit denen das Tool aufgerufen wird">
          {alsJson ? "Lesbar" : "Als JSON"}
        </button>
      )}
    </div>
  );
}
