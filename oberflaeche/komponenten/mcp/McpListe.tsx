// Liste links auf der MCP-Seite: oben die eingebauten Server, darunter die hinzugefügten aus mcp.json.
// „+“ öffnet den Editor für mcp.json – dort kommen Server hinzu oder weg.
import type { McpUebersicht } from "../../../gemeinsam/typen.ts";
import { Zeichen } from "../Zeichen.tsx";

/** Gewählt: der Editor für mcp.json */
export const dateiAuswahl = "__datei__";

interface Eigenschaften {
  uebersicht: McpUebersicht;
  gewaehlt: string;
  waehle: (schluessel: string) => void;
}

export function McpListe({ uebersicht, gewaehlt, waehle }: Eigenschaften) {
  const eintrag = (s: McpUebersicht["server"][number]) => (
    <button key={s.schluessel} className={s.schluessel === gewaehlt ? "listen-eintrag aktiv" : "listen-eintrag"} onClick={() => waehle(s.schluessel)}>
      <Zeichen name="server" groesse={14} />
      <span className="chat-titel">{s.name}</span>
      {s.leseFehler && <span className="fehler-punkt" title={`Auslesen fehlgeschlagen: ${s.leseFehler}`} />}
    </button>
  );
  const hinzugefuegt = uebersicht.server.filter((s) => !s.eingebaut);

  return (
    <aside className="seiten-liste">
      <div className="listen-titel erster">Eingebaut</div>
      {uebersicht.server.filter((s) => s.eingebaut).map(eintrag)}

      <div className="listen-titel mit-knopf">
        <span className="listen-titel-text">
          Hinzugefügt
          {uebersicht.meldungen.length > 0 && <span className="fehler-punkt" title="mcp.json hat Fehler" />}
        </span>
        <button
          className={gewaehlt === dateiAuswahl ? "knopf-symbol offen" : "knopf-symbol"}
          onClick={() => waehle(dateiAuswahl)}
          title="Server hinzufügen (mcp.json bearbeiten)"
        >
          <Zeichen name="plus" groesse={14} />
        </button>
      </div>
      {hinzugefuegt.map(eintrag)}
      {hinzugefuegt.length === 0 && <p className="leer klein">Noch keine</p>}
    </aside>
  );
}
