// Formular zum Eintragen oder Ändern eines MCP-Servers – als Prozess (Startbefehl) oder über eine
// Adresse (HTTP bzw. das ältere SSE). Argumente, Umgebungsvariablen und Kopfzeilen stehen je in einer
// Zeile – so lassen sich Windows-Pfade mit \ einfach hineinkopieren, ohne JSON-Schreibweise.
import { useState } from "react";
import type { McpArt, McpServerDaten } from "../../gemeinsam/typen.ts";

interface Eigenschaften {
  /** Fehlt bei einem neuen Server */
  vorhanden?: McpServerDaten;
  speichere: (daten: McpServerDaten) => void;
  abbrechen: () => void;
  beschaeftigt: boolean;
}

const zeilen = (text: string) => text.split(/\r?\n/).map((z) => z.trim()).filter(Boolean);

/** "NAME=wert" bzw. "Name: wert" je Zeile → { NAME: "wert" }. Getrennt wird am ersten Trennzeichen. */
function lesePaare(text: string, trenner: "=" | ":"): Record<string, string> {
  return Object.fromEntries(
    zeilen(text)
      .filter((z) => z.includes(trenner))
      .map((z) => [z.slice(0, z.indexOf(trenner)).trim(), z.slice(z.indexOf(trenner) + 1).trim()]),
  );
}

const alsZeilen = (paare: Record<string, string> | undefined, trenner: string) =>
  Object.entries(paare ?? {})
    .map(([k, v]) => `${k}${trenner}${v}`)
    .join("\n");

const artTexte: Record<McpArt, string> = {
  stdio: "Prozess (Startbefehl)",
  http: "HTTP (Streamable HTTP)",
  sse: "SSE (älteres Verfahren)",
};

export function McpServerFormular({ vorhanden, speichere, abbrechen, beschaeftigt }: Eigenschaften) {
  const [schluessel, setSchluessel] = useState(vorhanden?.schluessel ?? "");
  const [name, setName] = useState(vorhanden?.name ?? "");
  const [art, setArt] = useState<McpArt>(vorhanden?.art ?? "stdio");
  const [befehl, setBefehl] = useState(vorhanden?.befehl ?? "");
  const [argumente, setArgumente] = useState((vorhanden?.argumente ?? []).join("\n"));
  const [umgebung, setUmgebung] = useState(alsZeilen(vorhanden?.umgebung, "="));
  const [arbeitsordner, setArbeitsordner] = useState(vorhanden?.arbeitsordner ?? "");
  const [url, setUrl] = useState(vorhanden?.url ?? "");
  const [kopfzeilen, setKopfzeilen] = useState(alsZeilen(vorhanden?.kopfzeilen, ": "));

  function absenden() {
    speichere({
      schluessel: schluessel.trim(),
      name: name.trim(),
      art,
      befehl: befehl.trim(),
      argumente: zeilen(argumente),
      umgebung: lesePaare(umgebung, "="),
      arbeitsordner: arbeitsordner.trim(),
      url: url.trim(),
      kopfzeilen: lesePaare(kopfzeilen, ":"),
    });
  }

  return (
    <div className="formular">
      <label>
        Schlüssel
        <input value={schluessel} onChange={(e) => setSchluessel(e.target.value)} disabled={!!vorhanden} placeholder="z. B. jira" />
        <span className="hinweis">
          Kurz, Kleinbuchstaben, Ziffern und _, kein Bindestrich. Steht vor jedem Tool-Namen (jira-ticket_lesen) und lässt sich
          später nicht ändern.
        </span>
      </label>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Jira/Confluence" />
      </label>
      <label>
        Art
        <select value={art} onChange={(e) => setArt(e.target.value as McpArt)}>
          {(Object.keys(artTexte) as McpArt[]).map((a) => (
            <option key={a} value={a}>
              {artTexte[a]}
            </option>
          ))}
        </select>
        <span className="hinweis">
          Prozess: Die App bzw. Copilot startet den Server selbst. HTTP/SSE: Der Server läuft schon und ist über eine Adresse
          erreichbar.
        </span>
      </label>

      {art === "stdio" ? (
        <>
          <label>
            Startbefehl
            <input value={befehl} onChange={(e) => setBefehl(e.target.value)} placeholder="z. B. node oder npx" />
          </label>
          <label>
            Argumente
            <textarea value={argumente} onChange={(e) => setArgumente(e.target.value)} rows={3} placeholder={"eines je Zeile, z. B.\nD:\\mcp\\jira\\server.js"} />
          </label>
          <label>
            Umgebungsvariablen
            <textarea value={umgebung} onChange={(e) => setUmgebung(e.target.value)} rows={2} placeholder="NAME=wert, eine je Zeile (optional)" />
          </label>
          <label>
            Arbeitsordner
            <input value={arbeitsordner} onChange={(e) => setArbeitsordner(e.target.value)} placeholder="leer = Projektordner" />
          </label>
          <p className="hinweis">
            <code>{"{workspace}"}</code> in Argumenten, Umgebung oder Arbeitsordner wird durch den Arbeitsordner der Aufgabe ersetzt, für
            die der Server läuft (je Chat bzw. Agent ein eigener).
          </p>
        </>
      ) : (
        <>
          <label>
            Adresse
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={art === "http" ? "z. B. https://mcp.firma.de/mcp" : "z. B. https://mcp.firma.de/sse"} />
          </label>
          <label>
            Kopfzeilen
            <textarea value={kopfzeilen} onChange={(e) => setKopfzeilen(e.target.value)} rows={2} placeholder={"Name: Wert, eine je Zeile (optional), z. B.\nAuthorization: Bearer …"} />
            <span className="hinweis">Stehen im Klartext in der Datenbank der App.</span>
          </label>
        </>
      )}

      <div className="knopfreihe">
        <button className="knopf haupt" onClick={absenden} disabled={beschaeftigt}>
          {vorhanden ? "Speichern" : "Eintragen und Tools auslesen"}
        </button>
        <button className="knopf" onClick={abbrechen} disabled={beschaeftigt}>
          Abbrechen
        </button>
      </div>
    </div>
  );
}
