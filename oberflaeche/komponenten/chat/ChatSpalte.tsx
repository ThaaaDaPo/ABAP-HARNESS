// Spalte rechts im Chat (E-160): was in diesem Chat entstanden ist und was dazugehört – Plan des Agenten,
// geänderte Dateien, ABAP-Objekte, Downloads, beauftragte Agenten, angehängte Dateien, Projektgedächtnis,
// Kontext und Verbrauch. Ein Abschnitt erscheint nur, wenn er etwas enthält. Dateien und Objekte öffnen
// sich groß über dem Chat (GrossAnsicht). Geht über den Knopf oben rechts im Chat auf und zu; von selbst
// auf, sobald etwas hineinkommt (spaltenInhalt).
// Beauftragte Agenten lassen sich aufklappen: darunter steht, was die Spalte in ihrem Unter-Chat zeigt
// (UnterSpalte) – bei verschachtelten Orchestratoren wieder mit deren Agenten.
import { useEffect, useMemo, useState } from "react";
import { findeAenderungsId } from "../../../gemeinsam/aenderungs-hinweis.ts";
import type { ProjektDatei } from "../../../gemeinsam/projekt.ts";
import type { AdtAenderung, AdtEntwurf, AngehaengteDatei, BereitgestellteDatei, DateiStand, KontextStand, PlanSchritt, VerbrauchSumme } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";
import { groessenText } from "../../dateien-lesen.ts";
import { creditText, tokenText } from "../../verbrauch-text.ts";
import type { AuftragsDaten } from "../ablauf/AuftragsBaum.tsx";
import { Zeichen, type ZeichenName } from "../Zeichen.tsx";
import { fasseZusammen, zustand, zustandText } from "./AenderungsListe.tsx";
import type { AnsichtsInhalt } from "./GrossAnsicht.tsx";
import type { AnzeigeEreignis } from "./runden.ts";
import { UnterSpalte } from "./UnterSpalte.tsx";

export interface Eigenschaften {
  aufgabeId: string;
  /** Was sich aus dem Verlauf ablesen lässt (ausDemVerlauf) */
  aus: AusDemVerlauf;
  dateiStaende: DateiStand[];
  entwuerfe: AdtEntwurf[];
  /** Projekt des Chats, sonst null */
  projektId: string | null;
  verbrauch: VerbrauchSumme | null;
  kontext: KontextStand | null;
  /** Der Agent arbeitet gerade – ein laufender Planschritt dreht sich */
  aktiv: boolean;
  oeffne: (inhalt: AnsichtsInhalt) => void;
  zeigeChat: (aufgabeId: string) => void;
}

const name = (pfad: string) => pfad.split("/").at(-1) ?? pfad;
const ordner = (pfad: string) => pfad.split("/").slice(0, -1).join("/");

function Abschnitt({ titel, anzahl, children }: { titel: string; anzahl?: number | string; children: React.ReactNode }) {
  return (
    <section className="spalte-abschnitt">
      <h3>
        {titel}
        {anzahl !== undefined && <span className="spalte-anzahl">{anzahl}</span>}
      </h3>
      {children}
    </section>
  );
}

/** Eine Zeile: Zeichen, Name (mit Ordner leise davor), rechts ein Zusatz */
function Zeile(z: { zeichen: ZeichenName; pfad: string; zusatz?: React.ReactNode; titel?: string; klick?: () => void; href?: string }) {
  const inhalt = (
    <>
      <Zeichen name={z.zeichen} groesse={14} />
      <span className="spalte-name">
        {ordner(z.pfad) && <span className="spalte-ordner">{ordner(z.pfad)}/</span>}
        {name(z.pfad)}
      </span>
      {z.zusatz && <span className="spalte-zusatz">{z.zusatz}</span>}
    </>
  );
  if (z.href) {
    return (
      <a className="spalte-zeile" href={z.href} title={z.titel ?? z.pfad} download>
        {inhalt}
      </a>
    );
  }
  return (
    <button className="spalte-zeile" onClick={z.klick} title={z.titel ?? z.pfad}>
      {inhalt}
    </button>
  );
}

function Zahlen({ stand }: { stand: DateiStand }) {
  if (stand.geloescht) return <span className="leise">gelöscht</span>;
  if (stand.neu) return <span className="zaehler-rein">neu</span>;
  if (stand.rein === null) return null;
  return (
    <>
      <span className="zaehler-rein">+{stand.rein}</span> <span className="zaehler-raus">−{stand.raus}</span>
    </>
  );
}

function Plan({ schritte, aktiv }: { schritte: PlanSchritt[]; aktiv: boolean }) {
  return (
    <ol className="spalte-plan">
      {schritte.map((s, i) => (
        <li key={i} className={s.status}>
          {s.status === "erledigt" ? (
            <Zeichen name="haken" groesse={14} />
          ) : s.status === "laeuft" && aktiv ? (
            <span className="kreisel" />
          ) : (
            <Zeichen name="kreis" groesse={14} />
          )}
          <span>{s.text}</span>
        </li>
      ))}
    </ol>
  );
}

export type AuftragsStatus = "arbeitet" | "fertig" | "fehlgeschlagen" | "abgebrochen";

/** Ohne Ende arbeitet ein Auftrag nur, solange der Chat des Auftraggebers noch läuft */
function auftragsStatus(a: AuftragsDaten, aktiv: boolean): AuftragsStatus {
  const ende = a.ende;
  return ende ? (ende.abgebrochen ? "abgebrochen" : ende.erfolgreich ? "fertig" : "fehlgeschlagen") : aktiv ? "arbeitet" : "abgebrochen";
}

export type AusDemVerlauf = ReturnType<typeof ausDemVerlauf>;

/** Alles, was sich für die Spalte aus dem Verlauf ablesen lässt */
export function ausDemVerlauf(ereignisse: AnzeigeEreignis[]) {
  let plan: PlanSchritt[] = [];
  const downloads = new Map<string, BereitgestellteDatei>();
  const angehaengt: AngehaengteDatei[] = [];
  const auftraege = new Map<string, AuftragsDaten>();
  const aenderungIds: string[] = [];
  let adtStand = 0;
  let toolEnden = 0;
  for (const x of ereignisse) {
    if (x.art === "plan") plan = x.schritte;
    else if (x.art === "datei_bereitgestellt") downloads.set(x.datei.pfad, x.datei);
    else if (x.art === "nutzer_nachricht") angehaengt.push(...(x.dateien ?? []));
    else if (x.art === "auftrag_start") auftraege.set(x.auftragId, { auftragId: x.auftragId, aufgabeId: x.aufgabeId, agentName: x.agentName, auftrag: x.auftrag });
    else if (x.art === "auftrag_ende") {
      const a = auftraege.get(x.auftragId);
      if (a) a.ende = { erfolgreich: x.erfolgreich, ergebnis: x.ergebnis, abgebrochen: x.abgebrochen };
      // ABAP-Änderungen der beauftragten Agenten gehören mit zu diesem Chat
      for (const id of x.aenderungIds ?? []) if (!aenderungIds.includes(id)) aenderungIds.push(id);
    } else if (x.art === "tool_ende") {
      toolEnden++;
      const id = x.erfolgreich ? findeAenderungsId(x.ergebnis) : null;
      if (id && !aenderungIds.includes(id)) aenderungIds.push(id);
    } else if (x.art === "adt_behalten") {
      adtStand++;
      for (const id of x.aenderungIds) if (!aenderungIds.includes(id)) aenderungIds.push(id);
    } else if (x.art === "adt_zurueckgenommen" || x.art === "adt_entwurf_verworfen") adtStand++;
  }
  return { plan, downloads: [...downloads.values()], angehaengt, auftraege: [...auftraege.values()], aenderungIds, adtStand, toolEnden };
}

/**
 * Wie viel in der Spalte steht, das der Agent erzeugt hat – wächst die Zahl, geht die Spalte auf. Kontext,
 * Verbrauch, Projektgedächtnis und selbst Angehängtes zählen nicht: Die sind fast immer da bzw. schon bekannt.
 */
export function spaltenInhalt(aus: AusDemVerlauf, dateiStaende: DateiStand[], entwuerfe: AdtEntwurf[]): number {
  return (aus.plan.length > 0 ? 1 : 0) + aus.downloads.length + aus.auftraege.length + aus.aenderungIds.length + dateiStaende.length + entwuerfe.length;
}

export function ChatSpalte(e: Eigenschaften) {
  return (
    <aside className="chat-spalte">
      <SpaltenInhalt {...e} />
    </aside>
  );
}

/** Die Abschnitte der Spalte – in der Spalte selbst und aufgeklappt unter einem beauftragten Agenten */
export function SpaltenInhalt(e: Eigenschaften) {
  const { aufgabeId, aus, dateiStaende, entwuerfe, projektId, verbrauch, kontext, aktiv, oeffne, zeigeChat } = e;

  // ABAP-Änderungen des ganzen Chats, je Objekt zusammengefasst
  const [aenderungen, setAenderungen] = useState<AdtAenderung[]>([]);
  const idSchluessel = aus.aenderungIds.join(",");
  useEffect(() => {
    if (aus.aenderungIds.length === 0) return setAenderungen([]);
    Promise.all(aus.aenderungIds.map((id) => api.holeAenderung(id).catch(() => null))).then((liste) =>
      setAenderungen(liste.filter((a): a is AdtAenderung => a !== null)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idSchluessel, aus.adtStand]);
  const objekte = useMemo(() => fasseZusammen(aenderungen), [aenderungen]);
  const eigeneEntwuerfe = entwuerfe.filter((x) => !objekte.some((o) => o.name === x.name));

  // Projektgedächtnis – nach Tool-Aufrufen neu, denn der Agent pflegt es selbst
  const [projektDateien, setProjektDateien] = useState<ProjektDatei[]>([]);
  useEffect(() => {
    if (!projektId) return setProjektDateien([]);
    api.holeProjekt(projektId).then((p) => setProjektDateien(p.dateien), () => setProjektDateien([]));
  }, [projektId, aus.toolEnden]);

  // Je beauftragtem Agenten (Unter-Chat) eine Zeile, mit dem Stand seines letzten Auftrags
  const agenten = useMemo(() => {
    const jeChat = new Map<string, AuftragsDaten>();
    for (const a of aus.auftraege) jeChat.set(a.aufgabeId, a);
    return [...jeChat.values()].map((a) => ({ ...a, status: auftragsStatus(a, aktiv) }));
  }, [aus.auftraege, aktiv]);

  const kontextAnteil = kontext && kontext.grenze > 0 ? Math.min(1, kontext.aktuell / kontext.grenze) : null;
  const hatVerbrauch = !!verbrauch && verbrauch.aufrufe > 0;
  const leer =
    aus.plan.length === 0 &&
    dateiStaende.length === 0 &&
    objekte.length === 0 &&
    eigeneEntwuerfe.length === 0 &&
    aus.downloads.length === 0 &&
    aus.auftraege.length === 0 &&
    aus.angehaengt.length === 0 &&
    projektDateien.length === 0 &&
    !kontext &&
    !hatVerbrauch;

  return (
    <>
      {leer && <p className="leise-text spalte-leer">Noch nichts</p>}

      {aus.plan.length > 0 && (
        <Abschnitt titel="Plan" anzahl={`${aus.plan.filter((s) => s.status === "erledigt").length}/${aus.plan.length}`}>
          <Plan schritte={aus.plan} aktiv={aktiv} />
        </Abschnitt>
      )}

      {dateiStaende.length > 0 && (
        <Abschnitt titel="Dateien" anzahl={dateiStaende.length}>
          {dateiStaende.map((d) => (
            <Zeile
              key={d.pfad}
              zeichen="datei"
              pfad={d.pfad}
              zusatz={<Zahlen stand={d} />}
              klick={() =>
                oeffne({
                  titel: d.pfad,
                  download: d.geloescht ? undefined : api.arbeitsdateiAdresse(aufgabeId, d.pfad),
                  lade: () => api.holeDateiVergleich(aufgabeId, d.pfad).then((v) => [{ name: name(v.pfad), vorher: v.vorher, nachher: v.nachher }]),
                })
              }
            />
          ))}
        </Abschnitt>
      )}

      {(objekte.length > 0 || eigeneEntwuerfe.length > 0) && (
        <Abschnitt titel="ABAP-Objekte" anzahl={objekte.length + eigeneEntwuerfe.length}>
          {objekte.map((o) => {
            const status = zustand(o);
            const neu = o.aenderungen.some((a) => a.art === "angelegt");
            return (
              <Zeile
                key={o.name}
                zeichen="datei"
                pfad={o.name}
                zusatz={<span className={status === "offen" ? "" : "leise"}>{status === "offen" ? (neu ? "neu" : "geändert") : zustandText[status]}</span>}
                klick={() =>
                  oeffne({
                    titel: o.name,
                    lade: async () => o.teile.map((t) => ({ name: t.beschreibung || t.datei, vorher: neu ? null : t.vorher, nachher: t.nachher })),
                  })
                }
              />
            );
          })}
          {eigeneEntwuerfe.map((x) => (
            <Zeile
              key={`entwurf-${x.name}`}
              zeichen="datei"
              pfad={x.name}
              zusatz={<span className="leise">nicht gespeichert</span>}
              klick={() =>
                oeffne({
                  titel: x.name,
                  lade: () => api.holeEntwurfsVergleich(aufgabeId, x.name, x.aufgabeId).then((v) => v.teile.map((t) => ({ name: t.beschreibung || t.datei, vorher: t.vorher, nachher: t.nachher }))),
                })
              }
            />
          ))}
        </Abschnitt>
      )}

      {aus.downloads.length > 0 && (
        <Abschnitt titel="Downloads" anzahl={aus.downloads.length}>
          {aus.downloads.map((d) => (
            <Zeile
              key={d.pfad}
              zeichen="herunterladen"
              pfad={d.pfad}
              titel={d.beschreibung ?? d.pfad}
              zusatz={<span className="leise">{groessenText(d.groesse)}</span>}
              href={api.arbeitsdateiAdresse(aufgabeId, d.pfad)}
            />
          ))}
        </Abschnitt>
      )}

      {agenten.length > 0 && (
        <Abschnitt titel="Agenten" anzahl={agenten.length}>
          {agenten.map((a) => (
            <UnterSpalte
              key={a.aufgabeId}
              aufgabeId={a.aufgabeId}
              agentName={a.agentName}
              auftrag={a.auftrag}
              status={a.status}
              oeffne={oeffne}
              zeigeChat={zeigeChat}
            />
          ))}
        </Abschnitt>
      )}

      {aus.angehaengt.length > 0 && (
        <Abschnitt titel="Angehängt" anzahl={aus.angehaengt.length}>
          {aus.angehaengt.map((d) => (
            <Zeile key={d.pfad} zeichen="bueroklammer" pfad={d.name} titel={d.pfad} zusatz={<span className="leise">{groessenText(d.groesse)}</span>} href={api.dateiAdresse(aufgabeId, d.pfad)} />
          ))}
        </Abschnitt>
      )}

      {projektId && projektDateien.length > 0 && (
        <Abschnitt titel="Projekt">
          {projektDateien.map((d) => (
            <Zeile
              key={d.pfad}
              zeichen={d.art === "quelle" ? "bueroklammer" : "buch"}
              pfad={d.pfad}
              klick={() =>
                oeffne({
                  titel: d.pfad,
                  download: api.projektDateiAdresse(projektId, d.pfad),
                  lade: () => api.holeProjektDatei(projektId, d.textPfad ?? d.pfad).then((r) => [{ name: name(d.pfad), vorher: null, nachher: r.text }]),
                })
              }
            />
          ))}
        </Abschnitt>
      )}

      {(kontext || hatVerbrauch) && (
        <Abschnitt titel="Kontext">
          {kontext && kontextAnteil !== null && (
            <div className="spalte-kontext" title={`${kontext.aktuell.toLocaleString("de-DE")} von ${kontext.grenze.toLocaleString("de-DE")} Tokens im Context Window`}>
              <div className="spalte-balken">
                <div style={{ width: `${Math.round(kontextAnteil * 100)}%` }} className={kontextAnteil > 0.8 ? "voll" : ""} />
              </div>
              <span>
                {tokenText(kontext.aktuell)} / {tokenText(kontext.grenze)} · {Math.round(kontextAnteil * 100)} %
              </span>
            </div>
          )}
          {hatVerbrauch && (
            <div className="spalte-verbrauch" title={`${verbrauch!.aufrufe} Modellaufrufe in diesem Chat`}>
              {tokenText(verbrauch!.eingabeTokens + verbrauch!.ausgabeTokens)} Tokens · {creditText(verbrauch!)}
            </div>
          )}
        </Abschnitt>
      )}
    </>
  );
}
