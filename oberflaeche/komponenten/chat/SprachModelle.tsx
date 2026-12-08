// Solange Erkennung und Stimme fehlen: Stand des Downloads und wie es von Hand geht.
// Früher auf der Seite „Sprechen“, jetzt im Sprach-Panel des Chats (E-112).
import type { SprachModellStand, SprachStatus } from "../../../gemeinsam/typen.ts";

function modellZustand(m: SprachModellStand): string {
  switch (m.zustand) {
    case "vorhanden":
      return "vorhanden";
    case "laedt":
      return `wird geladen … ${m.geladenMb} von ca. ${m.groesseMb} MB`;
    case "entpackt":
      return "wird entpackt …";
    case "fehler":
      return `Fehler: ${m.fehler}`;
    default:
      return "fehlt";
  }
}

export function SprachModelle({ status, ladeNeu }: { status: SprachStatus; ladeNeu: () => void }) {
  const laedt = status.modelle.some((m) => m.zustand === "laedt" || m.zustand === "entpackt");
  const fehlgeschlagen = status.modelle.some((m) => m.zustand === "fehler");
  return (
    <div className="sprach-modelle">
      <div className="leise-text">Für das Sprechen braucht es einmalig zwei Modelle (Erkennung und Stimme). Sie laufen lokal auf diesem Rechner.</div>
      {status.modelle.map((m) => (
        <div key={m.name} className={`sprach-modell ${m.zustand}`}>
          <span>{m.titel}</span>
          <span className="leise-text">{modellZustand(m)}</span>
          {m.zustand === "laedt" && <progress max={m.groesseMb} value={m.geladenMb} />}
        </div>
      ))}
      {!laedt && (
        <div className="knopfreihe">
          <button className="knopf haupt" onClick={ladeNeu}>
            {fehlgeschlagen ? "Erneut laden" : "Jetzt laden"}
          </button>
        </div>
      )}
      {fehlgeschlagen && (
        <div className="hinweis">
          Klappt der Download nicht, lassen sich die Dateien von Hand holen und nach <code>{status.modellOrdner}</code> entpacken:
          <ul>
            {status.modelle
              .filter((m) => m.zustand !== "vorhanden")
              .map((m) => (
                <li key={m.name}>
                  <code>{m.adresse}</code>
                  {m.adresse.endsWith(".tar.bz2") ? (
                    <>
                      {" "}
                      – entpacken mit <code>tar -xjf {m.adresse.split("/").pop()} -C "{status.modellOrdner}"</code>
                    </>
                  ) : (
                    <> – Datei direkt in den Ordner legen</>
                  )}
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}
