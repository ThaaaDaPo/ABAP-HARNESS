// Seite „Geplante Aufgaben“ (seit 2026-12-13, ohne Seitenleiste): mittig alle Aufgaben, je mit rotem Punkt und
// Zähler, wenn neue Ausgaben da sind. Ein Klick zeigt die Aufgabe mit allen Läufen, „Öffnen“ einen Lauf als Chat
// zum Weiterschreiben und Freigeben. Die Läufe stehen bewusst nicht in der Chat-Liste der Seitenleiste.
import { useCallback, useEffect, useState } from "react";
import type { GeplanteAufgabe } from "../../gemeinsam/geplant.ts";
import type { Projekt } from "../../gemeinsam/projekt.ts";
import type { Agent, ModellInfo } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { AufgabenListe } from "../komponenten/geplant/AufgabenListe.tsx";
import { AufgabeUebersicht } from "../komponenten/geplant/AufgabeUebersicht.tsx";
import { GeplanterLaufChat } from "../komponenten/geplant/GeplanterLaufChat.tsx";
import { GeplantFormular } from "../komponenten/geplant/GeplantFormular.tsx";
import { useGebuendelt } from "../live/useGebuendelt.ts";
import { useUebersicht } from "../live/useUebersicht.ts";

interface Eigenschaften {
  geplantId: string | null;
  /** Der geöffnete Lauf (bzw. Unter-Chat darin), sonst null */
  laufId: string | null;
  waehle: (geplantId: string | null, laufId?: string | null) => void;
  projekte: Projekt[];
  zeigeProjekt: (id: string) => void;
  zeigeLauf: (nr: number) => void;
  zeigePostfach: () => void;
}

export function GeplantSeite({ geplantId, laufId, waehle, projekte, zeigeProjekt, zeigeLauf, zeigePostfach }: Eigenschaften) {
  const [liste, setListe] = useState<GeplanteAufgabe[]>([]);
  const [geladen, setGeladen] = useState(false);
  const [agenten, setAgenten] = useState<Agent[]>([]);
  const [modelle, setModelle] = useState<ModellInfo[]>([]);
  /** "neu" = neue Aufgabe anlegen, "aendern" = die gewählte bearbeiten */
  const [formular, setFormular] = useState<"neu" | "aendern" | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  const ladeListe = useCallback(() => {
    api
      .holeGeplante()
      .then((l) => {
        setListe(l);
        setGeladen(true);
      })
      .catch((e: Error) => setFehler(e.message));
  }, []);
  useEffect(ladeListe, [ladeListe]);
  // Läufe ändern ständig ihren Stand – höchstens einmal je halbe Sekunde neu laden
  const ladeGebuendelt = useGebuendelt(ladeListe, 500);
  useUebersicht("geplant", ladeGebuendelt);

  useEffect(() => {
    // Der Sprachassistent redet nur – für Aufgaben ohne Gespräch taugt er nicht
    api.holeAgenten().then((a) => setAgenten(a.filter((x) => x.id !== "sprache"))).catch((e: Error) => setFehler(e.message));
    api.holeModelle().then(setModelle).catch(() => setModelle([]));
  }, []);

  const gewaehlt = liste.find((g) => g.id === geplantId) ?? null;

  function zeige(id: string | null) {
    setFormular(null);
    setFehler(null);
    waehle(id, null);
  }

  let inhalt;
  if (laufId) {
    // Ein Lauf ist offen: die Chat-Seite des Laufs mit einer Leiste zurück zur Aufgabe
    inhalt = (
      <GeplanterLaufChat
        key={laufId}
        aufgabeId={laufId}
        name={gewaehlt?.name ?? "Geplante Aufgabe"}
        gesperrteTools={gewaehlt?.gesperrteTools ?? []}
        zurueck={() => waehle(geplantId, null)}
        oeffne={(id) => waehle(geplantId, id)}
        projekte={projekte}
        zeigeProjekt={zeigeProjekt}
        zeigeLauf={zeigeLauf}
        zeigePostfach={zeigePostfach}
      />
    );
  } else if (formular) {
    inhalt = (
      <section className="geplant-mitte">
        <GeplantFormular
          key={formular === "neu" ? "neu" : geplantId}
          vorher={formular === "aendern" ? gewaehlt : null}
          agenten={agenten}
          modelle={modelle}
          projekte={projekte}
          gespeichert={(g) => {
            setFormular(null);
            ladeListe();
            waehle(g.id, null);
          }}
          abbrechen={() => setFormular(null)}
        />
      </section>
    );
  } else if (gewaehlt) {
    inhalt = (
      <AufgabeUebersicht
        key={gewaehlt.id}
        aufgabe={gewaehlt}
        agentName={agenten.find((a) => a.id === gewaehlt.agentId)?.name ?? gewaehlt.agentId}
        modellName={modelle.find((m) => m.id === gewaehlt.modellWahl.modell)?.name ?? (gewaehlt.modellWahl.modell || "automatisch")}
        projekt={projekte.find((p) => p.id === gewaehlt.projektId) ?? null}
        zurueck={() => zeige(null)}
        bearbeiten={() => setFormular("aendern")}
        geaendert={ladeListe}
        geloescht={() => {
          ladeListe();
          zeige(null);
        }}
        oeffne={(id) => waehle(gewaehlt.id, id)}
        zeigePostfach={zeigePostfach}
        zeigeProjekt={zeigeProjekt}
      />
    );
  } else {
    inhalt = (
      <AufgabenListe
        liste={liste}
        geladen={geladen}
        agenten={agenten}
        waehle={zeige}
        neu={() => {
          waehle(null, null);
          setFormular("neu");
        }}
      />
    );
  }

  return (
    <div className="geplant-seite">
      {fehler && (
        <div className="fehlerleiste" onClick={() => setFehler(null)}>
          {fehler}
        </div>
      )}
      {inhalt}
    </div>
  );
}
