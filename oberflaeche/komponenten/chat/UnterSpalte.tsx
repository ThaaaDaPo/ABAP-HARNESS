// Ein beauftragter Agent in der Spalte rechts: eine Zeile mit Name und Stand; aufgeklappt darunter, was
// die Spalte in seinem Unter-Chat zeigt – Plan, Dateien, ABAP-Objekte, Downloads, seine eigenen Agenten,
// Kontext. Geladen wird erst beim Aufklappen und danach neu, sobald ein beauftragter Agent etwas tut
// (Hinweis „ablauf“, wie beim Ablauf-Baum). Der Pfeil rechts öffnet den Unter-Chat selbst.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AdtEntwurf, AufgabenStatus, DateiStand, KontextStand, VerbrauchSumme } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";
import { useGebuendelt } from "../../live/useGebuendelt.ts";
import { useUebersicht } from "../../live/useUebersicht.ts";
import { Zeichen } from "../Zeichen.tsx";
import { ausDemVerlauf, SpaltenInhalt, type AuftragsStatus } from "./ChatSpalte.tsx";
import type { AnsichtsInhalt } from "./GrossAnsicht.tsx";
import type { AnzeigeEreignis } from "./runden.ts";

interface Eigenschaften {
  aufgabeId: string;
  agentName: string;
  /** Der letzte Auftrag an ihn – als Tooltip */
  auftrag: string;
  status: AuftragsStatus;
  oeffne: (inhalt: AnsichtsInhalt) => void;
  zeigeChat: (aufgabeId: string) => void;
}

interface UnterChat {
  ereignisse: AnzeigeEreignis[];
  status: AufgabenStatus;
  verbrauch: VerbrauchSumme | null;
  kontext: KontextStand | null;
  dateiStaende: DateiStand[];
  entwuerfe: AdtEntwurf[];
}

export function UnterSpalte({ aufgabeId, agentName, auftrag, status, oeffne, zeigeChat }: Eigenschaften) {
  const [offen, setOffen] = useState(false);
  const [daten, setDaten] = useState<UnterChat | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  const lade = useCallback(() => {
    Promise.all([
      api.holeAufgabe(aufgabeId),
      api.holeDateiStaende(aufgabeId).catch(() => []),
      // Ohne ADT-Anbindung gibt es keine Entwürfe
      api.holeEntwuerfe(aufgabeId).catch(() => []),
    ]).then(
      ([chat, dateiStaende, entwuerfe]) => {
        setFehler(null);
        setDaten({ ereignisse: chat.ereignisse, status: chat.aufgabe.status, verbrauch: chat.verbrauch, kontext: chat.kontext, dateiStaende, entwuerfe });
      },
      (f: Error) => setFehler(f.message),
    );
  }, [aufgabeId]);
  const ladeGebuendelt = useGebuendelt(lade, 1000);

  useEffect(() => {
    if (offen) lade();
  }, [offen, lade]);
  // Der Hinweis nennt den obersten Chat – darunter auch verschachtelte Unter-Chats, also bei jedem Chat-Ablauf
  useUebersicht("ablauf", (ereignis) => {
    if (offen && (!ereignis || (ereignis.bereich === "ablauf" && ereignis.chat !== undefined))) ladeGebuendelt();
  });
  // Ende eines Auftrags: der letzte Stand (Status kommt aus dem Chat des Auftraggebers)
  useEffect(() => {
    if (offen) ladeGebuendelt();
  }, [status, offen, ladeGebuendelt]);

  const aus = useMemo(() => ausDemVerlauf(daten?.ereignisse ?? []), [daten]);

  return (
    <div className="spalte-unter">
      <div className="spalte-unter-kopf">
        <button className="spalte-zeile" onClick={() => setOffen(!offen)} title={auftrag} aria-expanded={offen}>
          <span className={`aufklapper${offen ? " offen" : ""}`}>
            <Zeichen name="pfeil" groesse={12} />
          </span>
          {status === "arbeitet" ? <span className="kreisel" /> : <Zeichen name="agent" groesse={14} />}
          <span className="spalte-name">{agentName}</span>
          <span className={`spalte-zusatz ${status === "fehlgeschlagen" ? "fehler" : "leise"}`}>{status}</span>
        </button>
        <button className="knopf-symbol" onClick={() => zeigeChat(aufgabeId)} title="Chat öffnen">
          <Zeichen name="chat" groesse={13} />
        </button>
      </div>
      {offen && (
        <div className="spalte-unter-inhalt">
          {fehler && <p className="leise-text spalte-leer">{fehler}</p>}
          {!daten && !fehler && <p className="leise-text spalte-leer">Lädt …</p>}
          {daten && (
            <SpaltenInhalt
              aufgabeId={aufgabeId}
              aus={aus}
              dateiStaende={daten.dateiStaende}
              entwuerfe={daten.entwuerfe}
              projektId={null}
              verbrauch={daten.verbrauch}
              kontext={daten.kontext}
              aktiv={daten.status === "arbeitet" || daten.status === "wartet"}
              oeffne={oeffne}
              zeigeChat={zeigeChat}
            />
          )}
        </div>
      )}
    </div>
  );
}
