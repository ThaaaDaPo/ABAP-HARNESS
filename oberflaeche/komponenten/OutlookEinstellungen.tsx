// Einstellung des eingebauten Outlook-MCP (Seite MCP-Server → Outlook): Übungspostfach oder das klassische
// Outlook über COM, dazu „Verbindung testen“. Gilt sofort, auch in laufenden Chats.
import { useEffect, useState } from "react";
import type { OutlookKonfiguration, OutlookUebersicht } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { Gegenstelle } from "./mcp/Gegenstelle.tsx";

export function OutlookEinstellungen() {
  const [uebersicht, setUebersicht] = useState<OutlookUebersicht | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [testErgebnis, setTestErgebnis] = useState<string | null>(null);

  useEffect(() => {
    api
      .holeOutlook()
      .then(setUebersicht)
      .catch((e) => setFehler(e.message));
  }, []);

  async function fuehreAus(aktion: () => Promise<void>) {
    setBeschaeftigt(true);
    setFehler(null);
    setTestErgebnis(null);
    try {
      await aktion();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  if (!uebersicht) return fehler ? <div className="fehlerleiste">{fehler}</div> : null;

  const waehle = (gegenstelle: OutlookKonfiguration["gegenstelle"]) =>
    fuehreAus(async () => setUebersicht(await api.speichereOutlook({ gegenstelle })));
  const outlook = uebersicht.konfiguration.gegenstelle === "outlook";

  return (
    <section className="adt-einstellungen">
      <div className="formular">
        <Gegenstelle
          optionen={[
            { wert: "simulation", text: "Übungspostfach", titel: "Ohne Outlook, zum Ausprobieren – es geht nichts hinaus" },
            {
              wert: "outlook",
              text: "Outlook",
              titel:
                "Das klassische Outlook auf diesem Rechner, über COM (PowerShell), ohne Anmeldung – mit dem Postfach, das in Outlook offen ist. " +
                "Das neue Outlook hat keine COM-Schnittstelle. Zeigt Outlook beim ersten Zugriff eine Sicherheitsabfrage („Ein Programm versucht …“), dort zulassen.",
            },
          ]}
          wert={uebersicht.konfiguration.gegenstelle}
          aendere={waehle}
          deaktiviert={beschaeftigt}
        />
        {outlook && !uebersicht.windows && <div className="fehlerleiste">COM gibt es nur unter Windows – hier geht nur das Übungspostfach.</div>}
        <div className="knopfreihe">
          <button
            className="knopf"
            onClick={() => fuehreAus(async () => setTestErgebnis((await api.outlookVerbindungTesten()).text))}
            disabled={beschaeftigt}
          >
            Verbindung testen
          </button>
        </div>
      </div>
      {beschaeftigt && <div className="hinweis">Einen Moment …</div>}
      {testErgebnis && <div className="hinweis">{testErgebnis}</div>}
      {fehler && <div className="fehlerleiste mehrzeilig">{fehler}</div>}
    </section>
  );
}
