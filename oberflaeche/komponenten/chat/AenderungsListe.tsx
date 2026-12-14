// Code-Änderungen einer Runde, unter der Antwort (E-108): je Objekt eine Zeile mit Namen und wie viele
// Zeilen hinzugekommen bzw. weggefallen sind. Aufgeklappt der Vergleich nebeneinander. Dazu:
//   Keep  – behalten: was noch nicht gespeichert ist, wird gespeichert, dann aktiviert (E-109)
//   Undo  – zurück: alten Stand zurückschreiben und aktivieren bzw. ein neu angelegtes Objekt löschen (E-31)
// Mehrere Änderungen am selben Objekt in einer Runde (anlegen, mehrmals speichern) sind eine Zeile:
// vorher = Stand vor der ersten, nachher = Stand nach der letzten. Undo nimmt sie von hinten zurück.
// Entwürfe (geändert, aber nicht gespeichert) stehen in der letzten Runde mit eigener Zeile.
// Im Chat eines Orchestrators stehen auch die Änderungen und Entwürfe der beauftragten Agenten hier.
import { useEffect, useMemo, useState } from "react";
import type { AdtAenderung, AdtEntwurf, AdtEntwurfsVergleich } from "../../../gemeinsam/typen.ts";
import { vergleicheZeilen } from "../../../gemeinsam/zeilenvergleich.ts";
import * as api from "../../api.ts";
import { Nebeneinander } from "../Nebeneinander.tsx";
import { Zeichen } from "../Zeichen.tsx";

export interface Teil {
  datei: string;
  beschreibung: string;
  vorher: string;
  nachher: string;
}

/** Was die Zeile über das Objekt weiß */
export interface ObjektAenderung {
  name: string;
  aenderungen: AdtAenderung[];
  teile: Teil[];
}

function zaehle(teile: Teil[]): { rein: number; raus: number } {
  let rein = 0;
  let raus = 0;
  for (const t of teile) {
    for (const s of vergleicheZeilen(t.vorher, t.nachher)) {
      if (s.art === "rein") rein++;
      else if (s.art === "raus") raus++;
    }
  }
  return { rein, raus };
}

/** Fasst die Änderungen eines Objekts zusammen: je Teil der Stand vor der ersten und nach der letzten */
export function fasseZusammen(aenderungen: AdtAenderung[]): ObjektAenderung[] {
  const jeObjekt = new Map<string, AdtAenderung[]>();
  for (const a of aenderungen) jeObjekt.set(a.objekt.name, [...(jeObjekt.get(a.objekt.name) ?? []), a]);
  return [...jeObjekt].map(([name, liste]) => {
    const teile = new Map<string, Teil>();
    for (const a of liste) {
      for (const t of a.teile) {
        const bisher = teile.get(t.teil);
        teile.set(t.teil, { datei: t.datei, beschreibung: t.beschreibung, vorher: bisher?.vorher ?? t.vorher, nachher: t.nachher });
      }
    }
    return { name, aenderungen: liste, teile: [...teile.values()] };
  });
}

export function zustand(o: ObjektAenderung): "offen" | "behalten" | "zurueck" | "geloescht" {
  const angelegt = o.aenderungen.find((a) => a.art === "angelegt");
  if (angelegt?.zurueckgenommen) return "geloescht";
  if (o.aenderungen.every((a) => a.zurueckgenommen)) return "zurueck";
  if (o.aenderungen.every((a) => a.behalten || a.zurueckgenommen)) return "behalten";
  return "offen";
}

export const zustandText = { behalten: "behalten", zurueck: "rückgängig gemacht", geloescht: "gelöscht" } as const;

interface ZeilenEigenschaften {
  name: string;
  /** „neu“, „geändert“ oder „nicht gespeichert“ */
  art: string;
  zahlen: { rein: number; raus: number } | null;
  teile: Teil[] | null;
  /** Wird beim ersten Aufklappen geladen (Entwürfe) */
  ladeTeile?: () => Promise<Teil[]>;
  status: "offen" | "behalten" | "zurueck" | "geloescht";
  statusHinweis?: string;
  gesperrt: boolean;
  nurLesen: boolean;
  behalte: () => Promise<unknown>;
  nimmZurueck: () => Promise<unknown>;
  undoTitel: string;
}

function AenderungsZeile(z: ZeilenEigenschaften) {
  const [offen, setOffen] = useState(false);
  /** Bei Entwürfen erst beim Aufklappen geladen */
  const [geladen, setGeladen] = useState<Teil[] | null>(null);
  const [laeuft, setLaeuft] = useState<"keep" | "undo" | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const teile = z.teile ?? geladen;

  // Der Vergleich ist bei langen Quelltexten nicht ganz billig – nur neu zählen, wenn sich etwas ändert
  const gezaehlt = useMemo(() => (teile ? zaehle(teile) : null), [teile]);
  const zahlen = z.zahlen ?? gezaehlt;

  async function klappe() {
    setOffen(!offen);
    if (!teile && z.ladeTeile) z.ladeTeile().then(setGeladen, (f: Error) => setFehler(f.message));
  }

  async function fuehreAus(art: "keep" | "undo") {
    setLaeuft(art);
    setFehler(null);
    try {
      await (art === "keep" ? z.behalte() : z.nimmZurueck());
    } catch (f) {
      setFehler((f as Error).message);
    } finally {
      setLaeuft(null);
    }
  }

  const offenBar = z.status === "offen" && !z.nurLesen;
  return (
    <div className={`aenderung ${z.status}`}>
      <div className="aenderung-zeile">
        <button className="aenderung-kopf" onClick={() => void klappe()} aria-expanded={offen}>
          <span className={`aufklapper${offen ? " offen" : ""}`}><Zeichen name="pfeil" groesse={12} /></span>
          <Zeichen name="datei" groesse={15} />
          <span className="aenderung-name">{z.name}</span>
          <span className="aenderung-art">{z.art}</span>
          {zahlen && (
            <span className="aenderung-zahlen">
              <span className="zaehler-rein">+{zahlen.rein}</span>
              <span className="zaehler-raus">−{zahlen.raus}</span>
            </span>
          )}
        </button>
        {offenBar ? (
          <span className="aenderung-knoepfe">
            <button className="knopf klein leise" onClick={() => void fuehreAus("undo")} disabled={z.gesperrt || laeuft !== null} title={z.gesperrt ? "Geht, sobald der Agent fertig ist" : z.undoTitel}>
              <Zeichen name="zurueck" groesse={13} /> {laeuft === "undo" ? "…" : "Undo"}
            </button>
            <button className="knopf klein haupt" onClick={() => void fuehreAus("keep")} disabled={z.gesperrt || laeuft !== null} title={z.gesperrt ? "Geht, sobald der Agent fertig ist" : "Behalten: speichern, falls nötig, und aktivieren"}>
              <Zeichen name="haken" groesse={13} /> {laeuft === "keep" ? "…" : "Keep"}
            </button>
          </span>
        ) : (
          z.status !== "offen" && <span className={`aenderung-status ${z.status}`} title={z.statusHinweis}>{zustandText[z.status]}</span>
        )}
      </div>
      {fehler && <div className="aenderung-fehler">{fehler}</div>}
      {offen && (
        <div className="aenderung-vergleich">
          {!teile && !fehler && <div className="leise-text">Lädt den Vergleich …</div>}
          {teile?.length === 0 && <div className="leise-text">Neu angelegt, noch ohne eigenen Quelltext.</div>}
          {teile?.map((t) => <Nebeneinander key={t.datei} titel={`${t.datei} · ${t.beschreibung}`} vorher={t.vorher} nachher={t.nachher} />)}
        </div>
      )}
    </div>
  );
}

interface Eigenschaften {
  aufgabeId: string;
  ids: string[];
  /** Nur in der letzten Runde: Objekte mit ungespeicherten Änderungen */
  entwuerfe?: AdtEntwurf[];
  /** Der Agent arbeitet in diesem Chat – dann nichts zurückschreiben */
  gesperrt: boolean;
  /** Ansicht ohne Knöpfe (Verlauf eines Agenten im Workflow) */
  nurLesen?: boolean;
  /** Ändert sich, wenn im Chat etwas behalten oder zurückgenommen wurde – dann neu laden */
  stand: number;
  /** Nach Keep/Undo: Entwürfe neu laden */
  geaendert: () => void;
}

export function AenderungsListe({ aufgabeId, ids, entwuerfe = [], gesperrt, nurLesen = false, stand, geaendert }: Eigenschaften) {
  const [aenderungen, setAenderungen] = useState<AdtAenderung[]>([]);
  const [neuLaden, setNeuLaden] = useState(0);
  const schluessel = ids.join(",");

  useEffect(() => {
    if (ids.length === 0) return setAenderungen([]);
    // Fehlt ein Änderungssatz (Arbeitsordner gelöscht), bleiben die übrigen
    Promise.all(ids.map((id) => api.holeAenderung(id).catch(() => null))).then((liste) => setAenderungen(liste.filter((a): a is AdtAenderung => a !== null)));
  }, [schluessel, stand, neuLaden]);

  const objekte = useMemo(() => fasseZusammen(aenderungen), [aenderungen]);
  // Ein Entwurf zu einem Objekt, das hier schon eine Zeile hat, geht in deren Keep mit auf
  const eigeneEntwuerfe = entwuerfe.filter((e) => !objekte.some((o) => o.name === e.name));
  if (objekte.length === 0 && eigeneEntwuerfe.length === 0) return null;

  const fertig = () => {
    setNeuLaden((n) => n + 1);
    geaendert();
  };

  return (
    <div className="aenderungen">
      {objekte.map((o) => {
        const angelegt = o.aenderungen.find((a) => a.art === "angelegt");
        const offeneIds = o.aenderungen.filter((a) => !a.zurueckgenommen && !a.behalten).map((a) => a.id);
        const entwurf = entwuerfe.find((e) => e.name === o.name);
        const status = zustand(o);
        return (
          <AenderungsZeile
            key={o.name}
            name={o.name}
            art={angelegt ? "neu" : entwurf ? "geändert, Teile nicht gespeichert" : "geändert"}
            zahlen={null}
            teile={o.teile}
            status={status}
            statusHinweis={o.aenderungen.map((a) => a.zurueckgenommen?.text ?? a.behalten?.text).filter(Boolean).join(" ")}
            gesperrt={gesperrt}
            nurLesen={nurLesen}
            undoTitel={angelegt ? "Neu angelegtes Objekt im System löschen" : "Alten Stand zurückschreiben und aktivieren"}
            behalte={async () => {
              await api.behalteAenderungen(aufgabeId, o.name, offeneIds);
              fertig();
            }}
            nimmZurueck={async () => {
              if (angelegt && !angelegt.zurueckgenommen) {
                if (!confirm(`${o.name} im SAP-System löschen?\n\nDas Objekt ist in diesem Chat neu angelegt worden. Löschen lässt sich nicht rückgängig machen.`)) return;
                await api.nimmAenderungZurueck(angelegt.id, aufgabeId);
              } else {
                if (!confirm(`Den Stand von ${o.name} vor diesen Änderungen zurückschreiben und aktivieren?`)) return;
                // Von hinten: Jede Rücknahme prüft, dass im System noch ihr Nachher steht
                for (const id of [...offeneIds].reverse()) await api.nimmAenderungZurueck(id, aufgabeId);
              }
              fertig();
            }}
          />
        );
      })}
      {eigeneEntwuerfe.map((e) => (
        <AenderungsZeile
          key={`entwurf-${e.name}`}
          name={e.name}
          art="nicht gespeichert"
          zahlen={null}
          teile={null}
          ladeTeile={() => api.holeEntwurfsVergleich(aufgabeId, e.name, e.aufgabeId).then((v: AdtEntwurfsVergleich) => v.teile)}
          status="offen"
          gesperrt={gesperrt}
          nurLesen={nurLesen}
          undoTitel="Ungespeicherte Änderungen verwerfen (Dateien wieder vom System holen)"
          behalte={async () => {
            await api.behalteAenderungen(aufgabeId, e.name, [], e.aufgabeId);
            fertig();
          }}
          nimmZurueck={async () => {
            if (!confirm(`Ungespeicherte Änderungen an ${e.name} verwerfen?`)) return;
            await api.verwirfEntwurf(aufgabeId, e.name, e.aufgabeId);
            fertig();
          }}
        />
      ))}
    </div>
  );
}
