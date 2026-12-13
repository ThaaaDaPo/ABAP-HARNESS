// Einstellung des eingebauten Outlook-MCP (Seite MCP-Server → Outlook): Übungspostfach oder das klassische
// Outlook über COM, dazu „Verbindung testen“. Gilt sofort, auch in laufenden Chats.
import { useEffect, useState } from "react";
import type { OutlookKonfiguration, OutlookUebersicht } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";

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
        <fieldset className="feld">
          <legend className="feld-titel">Gegenstelle</legend>
          <label className="haken">
            <input type="radio" checked={!outlook} onChange={() => waehle("simulation")} disabled={beschaeftigt} />
            Übungspostfach – ohne Outlook, zum Ausprobieren (es geht nichts hinaus)
          </label>
          <label className="haken">
            <input type="radio" checked={outlook} onChange={() => waehle("outlook")} disabled={beschaeftigt} />
            Outlook – das klassische Outlook auf diesem Rechner, über COM
          </label>
        </fieldset>
        {outlook && !uebersicht.windows && <div className="fehlerleiste">COM gibt es nur unter Windows – hier geht nur das Übungspostfach.</div>}
        <p className="hinweis">
          Die App steuert Outlook über PowerShell, ohne Anmeldung und ohne Passwort – mit dem Postfach, das in Outlook offen ist. Das neue
          Outlook hat keine COM-Schnittstelle. Zeigt Outlook beim ersten Zugriff eine Sicherheitsabfrage („Ein Programm versucht …“), dort
          zulassen. Gesendet wird mit dem Tool mail_senden; was ein Agent ohne Rückfrage darf, steht auf der Seite Agenten.
        </p>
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
      {beschaeftigt && <div className="denkt">Einen Moment …</div>}
      {testErgebnis && <div className="hinweis">{testErgebnis}</div>}
      {fehler && <div className="fehlerleiste mehrzeilig">{fehler}</div>}
    </section>
  );
}
