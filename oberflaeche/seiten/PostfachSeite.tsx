// Postfach-Seite: Freigaben, Rückfragen und Meldungen aus Workflows und geplanten Aufgaben, die ohne
// David laufen (E-52), offene zuerst. Freigaben aus Chats erledigt David im Chat – ebenso die von Workflows, die ein Agent
// im Chat gestartet hat (E-68). Oben filtern nach Stand und Art und suchen (Nummer, Tool, Lauf,
// Argumente, Ergebnis, Antwort) – alles in der Oberfläche, die Liste ist ohnehin geladen.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { PostfachArt, PostfachEintrag } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { PostfachKarte } from "../komponenten/PostfachKarte.tsx";
import { useUebersicht } from "../live/useUebersicht.ts";

type Stand = "offen" | "erledigt" | "alle";

const istOffen = (e: PostfachEintrag) => e.status === "offen" || e.status === "fehlgeschlagen";

/** Alles, wonach gesucht werden kann, klein geschrieben in einem Text */
function suchText(e: PostfachEintrag): string {
  return [`#${e.nr}`, e.server, e.tool, `${e.server}-${e.tool}`, e.aufgabeTitel, JSON.stringify(e.argumente), e.ergebnis ?? "", e.antwort ?? ""]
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
  const [eintraege, setEintraege] = useState<PostfachEintrag[]>([]);
  const [beschaeftigt, setBeschaeftigt] = useState<number | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [stand, setStand] = useState<Stand>("offen");
  const [art, setArt] = useState<PostfachArt | "alle">("alle");
  const [suche, setSuche] = useState("");

  const lade = useCallback(() => {
    api.holePostfach().then(setEintraege).catch((e) => setFehler(e.message));
  }, []);
  useEffect(lade, [lade]);
  useUebersicht("postfach", lade);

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

  const anzahlOffen = eintraege.filter(istOffen).length;
  const sichtbar = useMemo(() => {
    const woerter = suche.toLowerCase().split(/\s+/).filter(Boolean);
    return eintraege.filter((e) => {
      if (stand === "offen" && !istOffen(e)) return false;
      if (stand === "erledigt" && istOffen(e)) return false;
      if (art !== "alle" && e.art !== art) return false;
      const text = woerter.length > 0 ? suchText(e) : "";
      return woerter.every((w) => text.includes(w));
    });
  }, [eintraege, stand, art, suche]);

  return (
    <div className="detail postfach-seite">
      <h2>Postfach</h2>
      <p className="hinweis">
        {anzahlOffen === 0 ? "Nichts offen." : `${anzahlOffen} offen.`} Freigaben, Rückfragen und Meldungen aus Workflows und geplanten Aufgaben.
        Was in einem Chat entsteht, erledigst du direkt im Chat.
      </p>
      {fehler && <div className="fehlerleiste">{fehler}</div>}
      {eintraege.length > 0 && (
        <div className="filterleiste">
          <select value={stand} onChange={(e) => setStand(e.target.value as Stand)} aria-label="Stand">
            <option value="offen">Offen ({anzahlOffen})</option>
            <option value="erledigt">Erledigt</option>
            <option value="alle">Alle ({eintraege.length})</option>
          </select>
          <select value={art} onChange={(e) => setArt(e.target.value as PostfachArt | "alle")} aria-label="Art">
            <option value="alle">Alle Arten</option>
            <option value="freigabe">Freigaben</option>
            <option value="rueckfrage">Rückfragen</option>
            <option value="meldung">Meldungen</option>
          </select>
          <input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Suchen: Nummer, Tool, Workflow, Ticket, Text …" />
        </div>
      )}
      {eintraege.length === 0 && <p className="leer">Noch keine Einträge.</p>}
      {eintraege.length > 0 && sichtbar.length === 0 && <p className="leer">Nichts gefunden.</p>}

      {sichtbar.map((eintrag) => (
        <PostfachKarte
          key={eintrag.nr}
          eintrag={eintrag}
          beschaeftigt={beschaeftigt === eintrag.nr}
          aktionen={{
            freigeben: () => handle(eintrag.nr, () => api.freigeben(eintrag.nr)),
            verwerfen: () => handle(eintrag.nr, () => api.verwerfen(eintrag.nr)),
            zurKenntnis: () => handle(eintrag.nr, () => api.zurKenntnis(eintrag.nr)),
            antworten: (text) => handle(eintrag.nr, () => api.antworten(eintrag.nr, text)),
            ...(eintrag.workflowLauf !== null
              ? { zeigeLauf: () => zeigeLauf(eintrag.workflowLauf!) }
              : eintrag.geplantId !== null
                ? { zeigeChat: () => zeigeGeplant(eintrag.geplantId!, eintrag.aufgabeId) }
                : { zeigeChat: () => zeigeChat(eintrag.aufgabeId) }),
          }}
        />
      ))}
    </div>
  );
}
