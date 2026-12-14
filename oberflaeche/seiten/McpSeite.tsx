// MCP-Server-Seite: links oben die eingebauten Server (ADT, Outlook), darunter die hinzugefügten aus mcp.json
// mit „+“ für den Editor der Datei. Rechts der gewählte Server mit seinen Tools bzw. der Editor.
// Eigene Server stehen nur in mcp.json (Format wie bei GitHub Copilot in Eclipse oder VS Code); die eingebauten
// haben je ein eigenes Formular. Welcher Agent welchen Server benutzen darf und mit welchen Regeln, steht auf
// der Agenten-Seite.
import { useEffect, useState } from "react";
import type { McpUebersicht } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { McpDateiEditor } from "../komponenten/mcp/McpDateiEditor.tsx";
import { dateiAuswahl, McpListe } from "../komponenten/mcp/McpListe.tsx";
import { ServerAnsicht } from "../komponenten/mcp/ServerAnsicht.tsx";

export function McpSeite() {
  const [uebersicht, setUebersicht] = useState<McpUebersicht | null>(null);
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  /** Text im Editor; null = unverändert gegenüber der Datei */
  const [entwurf, setEntwurf] = useState<string | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    api
      .holeMcpUebersicht()
      .then((neu) => {
        setUebersicht(neu);
        // Anfangs der erste Server – ohne Server der Editor
        setGewaehlt((bisher) => bisher ?? neu.server[0]?.schluessel ?? dateiAuswahl);
      })
      .catch((e) => setFehler(e.message));
  }, []);

  /** Führt eine Änderung aus; der Server antwortet mit dem aktuellen Stand. */
  async function aendere(aktion: () => Promise<McpUebersicht>, danach?: () => void) {
    setBeschaeftigt(true);
    setFehler(null);
    try {
      setUebersicht(await aktion());
      danach?.();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  if (!uebersicht) return <div className="leer mitte">{fehler ?? "Lade …"}</div>;

  const aktuell = uebersicht.server.find((s) => s.schluessel === gewaehlt) ?? null;
  const waehle = (schluessel: string) => {
    setGewaehlt(schluessel);
    setFehler(null);
  };

  return (
    <div className="zweispaltig">
      <McpListe uebersicht={uebersicht} gewaehlt={gewaehlt ?? ""} waehle={waehle} />

      <section className="agent-seite">
        {fehler && <div className="fehlerleiste mehrzeilig">{fehler}</div>}
        {beschaeftigt && <div className="denkt mcp-beschaeftigt">Server werden gestartet und ausgelesen …</div>}

        {gewaehlt === dateiAuswahl && (
          <McpDateiEditor uebersicht={uebersicht} entwurf={entwurf} setzeEntwurf={setEntwurf} beschaeftigt={beschaeftigt} aendere={aendere} />
        )}
        {gewaehlt !== dateiAuswahl && !aktuell && <div className="leer mitte">Diesen Server gibt es nicht mehr.</div>}
        {aktuell && (
          <ServerAnsicht
            key={aktuell.schluessel}
            server={aktuell}
            beschaeftigt={beschaeftigt}
            liesTools={() => aendere(() => api.leseMcpTools(aktuell.schluessel))}
            bearbeiteDatei={() => waehle(dateiAuswahl)}
          />
        )}
      </section>
    </div>
  );
}
