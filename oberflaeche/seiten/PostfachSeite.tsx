// Postfach-Seite: alles, was ohne David läuft (Workflows und geplante Aufgaben, E-52), in vier Reitern –
//   Offen      Freigaben und Rückfragen, auf die ein Agent wartet
//   Meldungen  ausgeführte Aufrufe mit der Regel „melden“; ungelesene hervorgehoben
//   Fertig     beendete Läufe geplanter Aufgaben mit ihrem Ergebnis; ungesehene hervorgehoben
//   Erledigt   entschiedene Freigaben und Rückfragen
// Jeder Eintrag zeigt, woher er kommt (geplante Aufgabe oder Workflow) und welcher Agent warum handelt.
// Freigaben aus Chats erledigt David im Chat (E-52, E-68). Gefiltert und gesucht wird in der Oberfläche.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FertigerLauf } from "../../gemeinsam/geplant.ts";
import type { PostfachEintrag } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { EintragKarte } from "../komponenten/postfach/EintragKarte.tsx";
import { FertigKarte } from "../komponenten/postfach/FertigKarte.tsx";
import { frageVon, istOffen } from "../komponenten/postfach/texte.ts";
import { Zeichen, type ZeichenName } from "../komponenten/Zeichen.tsx";
import { useGebuendelt } from "../live/useGebuendelt.ts";
import { useUebersicht } from "../live/useUebersicht.ts";

type Reiter = "offen" | "meldungen" | "fertig" | "erledigt";
type Quelle = "alle" | "geplant" | "workflow";

const reiterNamen: Record<Reiter, string> = { offen: "Offen", meldungen: "Meldungen", fertig: "Fertig", erledigt: "Erledigt" };
const leerZeichen: Record<Reiter, ZeichenName> = { offen: "haken", meldungen: "info", fertig: "uhr", erledigt: "postfach" };
const leerText: Record<Reiter, string> = { offen: "Nichts offen", meldungen: "Keine Meldungen", fertig: "Noch nichts fertig", erledigt: "Nichts erledigt" };

function gehoertZu(e: PostfachEintrag, reiter: Reiter): boolean {
  if (reiter === "meldungen") return e.art === "meldung";
  if (e.art === "meldung") return false;
  return reiter === "offen" ? istOffen(e) : reiter === "erledigt" && !istOffen(e);
}

/** Alles, wonach gesucht werden kann, klein geschrieben in einem Text */
function suchText(e: PostfachEintrag): string {
  const k = e.kontext;
  return [`#${e.nr}`, e.server, e.tool, e.aufgabeTitel, frageVon(e), JSON.stringify(e.argumente), e.ergebnis, e.antwort, k?.quelle.name, k?.agent, k?.anlass]
    .join("\n")
    .toLowerCase();
}

interface Eigenschaften {
  zeigeChat: (aufgabeId: string) => void;
  zeigeLauf: (nr: number) => void;
  /** Zum Lauf einer geplanten Aufgabe (bzw. dem darin beauftragten Agenten) */
  zeigeGeplant: (geplantId: string, aufgabeId: string) => void;
}

export function PostfachSeite({ zeigeChat, zeigeLauf, zeigeGeplant }: Eigenschaften) {
  const [eintraege, setEintraege] = useState<PostfachEintrag[] | null>(null);
  const [fertige, setFertige] = useState<FertigerLauf[]>([]);
  const [beschaeftigt, setBeschaeftigt] = useState<number | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [reiter, setReiter] = useState<Reiter | null>(null);
  const [quelle, setQuelle] = useState<Quelle>("alle");
  const [suche, setSuche] = useState("");

  const lade = useCallback(() => {
    api.holePostfach().then(setEintraege).catch((e) => setFehler(e.message));
  }, []);
  const ladeFertige = useCallback(() => {
    api.holeFertigeLaeufe().then(setFertige).catch((e) => setFehler(e.message));
  }, []);
  useEffect(lade, [lade]);
  useEffect(ladeFertige, [ladeFertige]);
  useUebersicht("postfach", lade);
  useUebersicht("geplant", useGebuendelt(ladeFertige, 500));

  /** Führt eine Aktion aus; der Server antwortet mit der aktuellen Liste. */
  async function handle(nr: number, aktion: () => Promise<PostfachEintrag[]>) {
    setBeschaeftigt(nr);
    setFehler(null);
    try {
      setEintraege(await aktion());
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(null);
    }
  }

  async function laufGelesen(aufgabeId?: string) {
    // Sofort sichtbar, der Server bestätigt mit dem nächsten Laden
    setFertige((vorher) => vorher.map((l) => (!aufgabeId || l.aufgabeId === aufgabeId ? { ...l, neu: false } : l)));
    await api.markiereLaufGesehen(aufgabeId).catch((e: Error) => setFehler(e.message));
  }

  const liste = eintraege ?? [];
  const anzahl: Record<Reiter, number> = {
    offen: liste.filter((e) => e.art !== "meldung" && istOffen(e)).length,
    meldungen: liste.filter((e) => e.art === "meldung" && istOffen(e)).length,
    fertig: fertige.filter((l) => l.neu).length,
    erledigt: 0,
  };

  // Ohne Wahl: der erste Reiter, in dem etwas zu tun ist
  const aktiv: Reiter = reiter ?? (["offen", "meldungen", "fertig"] as Reiter[]).find((r) => anzahl[r] > 0) ?? "offen";

  const woerter = suche.toLowerCase().split(/\s+/).filter(Boolean);
  const sichtbar = useMemo(
    () =>
      liste.filter((e) => {
        if (!gehoertZu(e, aktiv)) return false;
        if (quelle === "geplant" && e.geplantId === null) return false;
        if (quelle === "workflow" && e.workflowLauf === null) return false;
        const text = woerter.length > 0 ? suchText(e) : "";
        return woerter.every((w) => text.includes(w));
      }),
    [liste, aktiv, quelle, woerter.join(" ")],
  );
  const sichtbareFertige = fertige.filter((l) => {
    const text = woerter.length > 0 ? [l.name, l.agent, l.ergebnis, l.meldung].join("\n").toLowerCase() : "";
    return woerter.every((w) => text.includes(w));
  });

  function oeffne(e: PostfachEintrag) {
    if (e.workflowLauf !== null) zeigeLauf(e.workflowLauf);
    else if (e.geplantId !== null) zeigeGeplant(e.geplantId, e.aufgabeId);
    else zeigeChat(e.aufgabeId);
  }

  const leer = aktiv === "fertig" ? sichtbareFertige.length === 0 : sichtbar.length === 0;
  const allesGelesen =
    aktiv === "meldungen" && anzahl.meldungen > 0
      ? () => handle(-1, api.alleMeldungenGelesen)
      : aktiv === "fertig" && anzahl.fertig > 0
        ? () => laufGelesen()
        : null;

  return (
    <div className="detail postfach-seite">
      <div className="pf-seitenkopf">
        <h2>Postfach</h2>
        <label className="pf-suche">
          <Zeichen name="suche" groesse={14} />
          <input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Suchen" />
        </label>
      </div>

      <div className="pf-leiste">
        <nav className="pf-reiter">
          {(Object.keys(reiterNamen) as Reiter[]).map((r) => (
            <button key={r} className={r === aktiv ? "aktiv" : ""} onClick={() => setReiter(r)}>
              {reiterNamen[r]}
              {anzahl[r] > 0 && <span className={`pf-zahl ${r}`}>{anzahl[r]}</span>}
            </button>
          ))}
        </nav>
        <span className="leiste-luecke" />
        {allesGelesen && (
          <button className="knopf klein leise" onClick={allesGelesen} disabled={beschaeftigt !== null}>
            <Zeichen name="haken" groesse={13} /> Alle gelesen
          </button>
        )}
        {aktiv !== "fertig" && (
          <div className="modus-umschalter" role="group" aria-label="Quelle">
            <button className={quelle === "alle" ? "aktiv" : ""} onClick={() => setQuelle("alle")}>
              Alle
            </button>
            <button className={quelle === "geplant" ? "aktiv" : ""} onClick={() => setQuelle("geplant")} title="Geplante Aufgaben">
              <Zeichen name="uhr" groesse={13} />
            </button>
            <button className={quelle === "workflow" ? "aktiv" : ""} onClick={() => setQuelle("workflow")} title="Workflows">
              <Zeichen name="workflow" groesse={13} />
            </button>
          </div>
        )}
      </div>

      {fehler && <div className="fehlerleiste">{fehler}</div>}

      {eintraege !== null && leer && (
        <div className="pf-leer">
          <Zeichen name={woerter.length > 0 ? "suche" : leerZeichen[aktiv]} groesse={22} />
          <span>{woerter.length > 0 ? "Nichts gefunden" : leerText[aktiv]}</span>
        </div>
      )}

      <div className="pf-liste">
        {aktiv === "fertig"
          ? sichtbareFertige.map((lauf) => (
              <FertigKarte
                key={lauf.aufgabeId}
                lauf={lauf}
                gelesen={() => laufGelesen(lauf.aufgabeId)}
                oeffnen={() => {
                  if (lauf.neu) laufGelesen(lauf.aufgabeId);
                  zeigeGeplant(lauf.geplantId, lauf.aufgabeId);
                }}
              />
            ))
          : sichtbar.map((eintrag) => (
              <EintragKarte
                key={eintrag.nr}
                eintrag={eintrag}
                beschaeftigt={beschaeftigt === eintrag.nr}
                aktionen={{
                  freigeben: () => handle(eintrag.nr, () => api.freigeben(eintrag.nr)),
                  verwerfen: () => handle(eintrag.nr, () => api.verwerfen(eintrag.nr)),
                  zurKenntnis: () => handle(eintrag.nr, () => api.zurKenntnis(eintrag.nr)),
                  antworten: (text) => handle(eintrag.nr, () => api.antworten(eintrag.nr, text)),
                  oeffnen: () => oeffne(eintrag),
                }}
              />
            ))}
      </div>
    </div>
  );
}
