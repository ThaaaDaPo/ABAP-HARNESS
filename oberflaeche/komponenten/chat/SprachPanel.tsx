// Sprechen im Chat (E-112): erscheint über dem Eingabefeld, wenn das Mikrofon angeklickt wird.
// Der Sprachassistent antwortet schnell und gibt echte Arbeit an den Agenten dieses Chats weiter;
// was der Agent tut, steht wie immer im Chat. Hier steht das ganze Gespräch: was David sagt, was der
// Sprachassistent antwortet, jeder seiner Werkzeug-Aufrufe und alles, was die App ihm mitschickt.
// Das Panel gehört zu genau einem Chat: Chat gewechselt oder Panel zu → Gespräch beendet.
import { useEffect, useRef, useState } from "react";
import type { ModellInfo, ModellWahl as Wahl, SprachStatus } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";
import { useGespraech, type AnzeigeZustand, type Beitrag } from "../../sprache/useGespraech.ts";
import { ModellWahl } from "../ModellWahl.tsx";
import { Zeichen } from "../Zeichen.tsx";
import { SprachModelle } from "./SprachModelle.tsx";

const zustandsText: Record<AnzeigeZustand, string> = {
  aus: "Bereit",
  startet: "Startet …",
  hoert: "Hört zu",
  erkennt: "Erkennt …",
  denkt: "Denkt …",
  spricht: "Spricht",
};

const tempi = [
  { wert: 0.9, text: "langsam" },
  { wert: 1, text: "normal" },
  { wert: 1.1, text: "etwas schneller" },
  { wert: 1.25, text: "schnell" },
];

/** Das Tempo merkt sich der Browser – es ist eine Vorliebe, keine Einstellung des Agenten */
const tempoSchluessel = "sprechtempo";

interface Eigenschaften {
  aufgabeId: string;
  schliesse: () => void;
}

/** Eine Zeile im Gespräch. Werkzeug-Aufrufe und Meldungen lassen sich aufklappen: genau das, was ans Modell ging. */
function SprachBeitrag({ beitrag: b }: { beitrag: Beitrag }) {
  const zeichen = b.rolle === "werkzeug" ? (b.stand === "laeuft" ? null : b.stand === "fehler" ? "kreuz" : "werkzeug") : b.rolle === "hinweis" ? "info" : null;
  const kopf = (
    <>
      {b.rolle === "werkzeug" && b.stand === "laeuft" && <span className="kreisel klein" />}
      {zeichen && <Zeichen name={zeichen} groesse={12} />}
      <span>{b.text || "…"}</span>
      {b.info && <span className="sprach-info">{b.info}</span>}
    </>
  );
  if (!b.details) return <div className={`sprach-beitrag ${b.rolle}`}>{kopf}</div>;
  return (
    <details className={`sprach-beitrag ${b.rolle}${b.stand === "fehler" ? " fehler" : ""}`}>
      <summary>{kopf}</summary>
      <pre>{b.details}</pre>
    </details>
  );
}

export function SprachPanel({ aufgabeId, schliesse }: Eigenschaften) {
  const [status, setStatus] = useState<SprachStatus | null>(null);
  const [modelle, setModelle] = useState<ModellInfo[]>([]);
  const [tempo, setTempo] = useState(() => Number(localStorage.getItem(tempoSchluessel)) || 1);
  const [einstellungenOffen, setEinstellungenOffen] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const gespraech = useGespraech();
  const gestartet = useRef(false);
  const verlaufEnde = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.holeSprachStatus().then(setStatus).catch((e: Error) => setFehler(e.message));
    api.holeModelle().then(setModelle).catch(() => setModelle([]));
  }, []);

  // Während Modelle geladen werden, den Stand regelmäßig holen
  const laedt = status?.modelle.some((m) => m.zustand === "laedt" || m.zustand === "entpackt") ?? false;
  useEffect(() => {
    if (!laedt) return;
    const zeitgeber = setInterval(() => api.holeSprachStatus().then(setStatus).catch(() => {}), 1000);
    return () => clearInterval(zeitgeber);
  }, [laedt]);

  // Sind die Modelle da, startet das Gespräch gleich – der Klick aufs Mikrofon war die Absicht.
  // Der Merker verhindert den doppelten Start im StrictMode.
  const bereit = status?.bereit ?? false;
  useEffect(() => {
    if (!bereit || gestartet.current) return;
    gestartet.current = true;
    void gespraech.starte(aufgabeId, tempo).then(() => api.holeSprachStatus().then(setStatus).catch(() => {}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bereit]);

  useEffect(() => {
    verlaufEnde.current?.scrollIntoView({ block: "nearest" });
  }, [gespraech.beitraege]);

  async function aendereModell(modellWahl: Wahl) {
    if (!status) return;
    try {
      const { id: _id, erstelltAm: _erstellt, ...daten } = status.agent;
      const neu = await api.speichereAgent(status.agent.id, { ...daten, modellWahl });
      setStatus({ ...status, agent: neu });
    } catch (e) {
      setFehler((e as Error).message);
    }
  }

  function aendereTempo(wert: number) {
    setTempo(wert);
    localStorage.setItem(tempoSchluessel, String(wert));
    gespraech.setzeTempo(wert);
  }

  const laeuft = gespraech.zustand !== "aus";
  const zeigeFehler = fehler ?? gespraech.fehler ?? status?.fehler ?? null;

  return (
    <div className={`sprach-panel ${gespraech.zustand}`}>
      <div className="sprach-kopf">
        <span
          className={`sprach-kugel ${gespraech.stumm ? "stumm" : gespraech.zustand}`}
          style={{ transform: gespraech.zustand === "hoert" ? `scale(${1 + gespraech.pegel * 0.6})` : undefined }}
          aria-hidden
        />
        <div className="sprach-titel">
          <strong>{status?.agent.name ?? "Sprachassistent"}</strong>
          <span className="leise-text">
            {gespraech.stumm && laeuft ? "Stumm" : zustandsText[gespraech.zustand]}
            {gespraech.modell && ` · ${gespraech.modell}`}
          </span>
        </div>
        <span className="leiste-luecke" />
        {laeuft && (
          <>
            <button className={`rund-knopf${gespraech.stumm ? " an" : ""}`} onClick={() => gespraech.setzeStumm(!gespraech.stumm)} title={gespraech.stumm ? "Mikrofon an" : "Stumm schalten"} aria-pressed={gespraech.stumm}>
              <Zeichen name={gespraech.stumm ? "mikrofonAus" : "mikrofon"} groesse={16} />
            </button>
            <button className="rund-knopf" onClick={gespraech.unterbreche} disabled={gespraech.zustand === "hoert"} title="Unterbrechen">
              <Zeichen name="pause" groesse={16} />
            </button>
          </>
        )}
        <button className={`rund-knopf${einstellungenOffen ? " an" : ""}`} onClick={() => setEinstellungenOffen(!einstellungenOffen)} title="Einstellungen fürs Sprechen" aria-expanded={einstellungenOffen}>
          <Zeichen name="einstellungen" groesse={16} />
        </button>
        <button
          className="rund-knopf"
          onClick={() => {
            gespraech.beende();
            schliesse();
          }}
          title="Sprechen beenden"
        >
          <Zeichen name="kreuz" groesse={16} />
        </button>
      </div>

      {einstellungenOffen && status && (
        <div className="sprach-einstellungen">
          <div className="modell-wahl">
            <ModellWahl modelle={modelle} wahl={status.agent.modellWahl} aendere={(wahl) => void aendereModell(wahl)} standardText="Automatisch (schnell)" />
          </div>
          <label>
            Tempo
            <select value={tempo} onChange={(e) => aendereTempo(Number(e.target.value))}>
              {tempi.map((t) => (
                <option key={t.wert} value={t.wert}>
                  {t.text}
                </option>
              ))}
            </select>
          </label>
          <label className="haken-feld" title="Ohne Headset hört das Mikrofon die Stimme mit und unterbricht sich womöglich selbst.">
            <input type="checkbox" checked={gespraech.unterbrechenErlaubt} onChange={(e) => gespraech.setUnterbrechenErlaubt(e.target.checked)} />
            Durch Sprechen unterbrechen (mit Headset)
          </label>
          <div className="leise-text">Persönlichkeit und Modell lassen sich auch auf der Seite „Agenten“ einstellen.</div>
        </div>
      )}

      {zeigeFehler && <div className="fehler-text">{zeigeFehler}</div>}

      {status && !status.bereit && !status.fehler && (
        <SprachModelle status={status} ladeNeu={() => api.ladeSprachModelle().then(setStatus).catch((e: Error) => setFehler(e.message))} />
      )}

      {status?.bereit && !laeuft && gespraech.zustand === "aus" && gestartet.current && (
        <div className="knopfreihe">
          <button className="knopf" onClick={() => void gespraech.starte(aufgabeId, tempo)}>
            Erneut starten
          </button>
        </div>
      )}

      {laeuft && (
        <div className="sprach-verlauf">
          {gespraech.beitraege.length === 0 && (
            <div className="leise-text">Sag, was zu tun ist – zum Beispiel „Leg mir einen Report an, der …“ oder „Wie ist der Stand?“</div>
          )}
          {gespraech.beitraege.map((b, i) => (
            <SprachBeitrag key={b.aufrufId ?? `${b.rolle}-${b.runde}-${i}`} beitrag={b} />
          ))}
          <div ref={verlaufEnde} />
        </div>
      )}
    </div>
  );
}
