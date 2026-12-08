// Das Endergebnis eines Laufs: je Output-Baustein ein Abschnitt – Markdown (über den bereinigten
// Markdown-Baustein), Tabelle oder Datei zum Herunterladen. Kein HTML aus dem Ergebnis, kein Code.
// Jeder Abschnitt lässt sich kopieren: Markdown als Text, Tabellen mit Tabulatoren (lassen sich so direkt
// in Excel einfügen).
import type { ErgebnisAbschnitt } from "../../../gemeinsam/workflow/typen.ts";
import { ergebnisDateiAdresse } from "../../api.ts";
import { KopierKnopf } from "../KopierKnopf.tsx";
import { Markdown } from "../Markdown.tsx";

/** Zellen: Texte direkt, Listen von Texten mit Komma, alles andere als JSON */
function zelle(wert: unknown): string {
  if (wert === null || wert === undefined) return "";
  if (typeof wert === "string" || typeof wert === "number" || typeof wert === "boolean") return String(wert);
  if (Array.isArray(wert) && wert.every((w) => typeof w !== "object" || w === null)) return wert.join(", ");
  return JSON.stringify(wert);
}

/** Was „Kopieren“ in die Zwischenablage legt */
function kopierText(a: ErgebnisAbschnitt): string {
  if (a.darstellung === "markdown") return a.text;
  if (a.darstellung === "datei") return a.inhalt;
  // Tabulatoren und Zeilenumbrüche in Zellen würden die Tabelle zerreißen
  const sauber = (text: string) => text.replace(/[\t\r\n]+/g, " ");
  return [a.spalten, ...a.zeilen.map((z) => a.spalten.map((s) => zelle(z[s])))].map((zeile) => zeile.map(sauber).join("\t")).join("\n");
}

export function ErgebnisAnzeige({ laufNr, abschnitte }: { laufNr: number; abschnitte: ErgebnisAbschnitt[] }) {
  if (abschnitte.length === 0) return <p className="hinweis">Kein Ergebnis – der Workflow hat keinen Output.</p>;
  return (
    <div className="ergebnis-abschnitte">
      {abschnitte.map((a, i) => (
        <section key={i} className="ergebnis-abschnitt">
          <div className="ergebnis-kopf">
            <div className="tool-ueberschrift">{a.titel}</div>
            <KopierKnopf text={kopierText(a)} titel={a.darstellung === "tabelle" ? "Tabelle kopieren (für Excel)" : "Kopieren"} />
          </div>
          {a.darstellung === "markdown" && <Markdown text={a.text} />}
          {a.darstellung === "tabelle" &&
            (a.zeilen.length === 0 ? (
              <p className="leer">Keine Einträge.</p>
            ) : (
              <div className="ergebnis-tabelle">
                <table className="tabelle">
                  <thead>
                    <tr>
                      {a.spalten.map((s) => (
                        <th key={s}>{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {a.zeilen.map((z, j) => (
                      <tr key={j} className={z.fehler ? "zeile-fehler" : undefined}>
                        {a.spalten.map((s) => (
                          <td key={s}>{zelle(z[s])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          {a.darstellung === "datei" && (
            <div className="zeile-klein">
              <a className="knopf-klein" href={ergebnisDateiAdresse(laufNr, i)} download={a.dateiname}>
                ⤓ {a.dateiname}
              </a>
              <span className="hinweis">{a.inhalt.length.toLocaleString("de-DE")} Zeichen</span>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
