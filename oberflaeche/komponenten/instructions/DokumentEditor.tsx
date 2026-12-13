// Der „schöne“ Editor für eine Markdown-Datei: oben der Kopf als Formular, darunter die Abschnitte als
// Karten (gelesen wie fertiges Markdown, ein Klick zum Schreiben), unten Bausteine für neue Abschnitte.
// Im Hintergrund bleibt es eine .md-Datei: Jede Änderung ergibt sofort den neuen Text (aendere). Was nicht
// angefasst wird, bleibt Zeichen für Zeichen, wie es war.
//
// Die Abschnitte werden nur neu zerlegt, wenn der Text von außen kommt (Laden, Markdown-Modus). Beim Tippen
// nicht – sonst würde eine getippte ##-Zeile den Abschnitt mitten im Schreiben teilen.
import { useEffect, useRef, useState } from "react";
import {
  aendereAbschnitt,
  neuerAbschnitt,
  ordne,
  setzeZusammen,
  zerlegeAbschnitte,
  type Abschnitt,
} from "../../../gemeinsam/markdown/abschnitte.ts";
import { fuegeKopfAn, trenneKopf } from "../../../gemeinsam/markdown/kopf.ts";
import { Zeichen } from "../Zeichen.tsx";
import { AbschnittKarte } from "./AbschnittKarte.tsx";
import { KopfFelder } from "./KopfFelder.tsx";
import { abschnitteFuer, felderFuer, hinweisZu, type DateiArt } from "./vorlagen.ts";

interface Eigenschaften {
  text: string;
  aendere: (text: string) => void;
  art: DateiArt;
  /** Dateien im Skill – für den Baustein „Dateien im Skill“ */
  dateien?: string[];
  /** Bei Skills: der Ordnername (name im Kopf soll gleich sein) */
  ordnerName?: string;
}

interface Stand {
  innen: string | null;
  abschnitte: Abschnitt[];
}

function zerlege(text: string): Stand {
  const { innen, rumpf } = trenneKopf(text);
  return { innen, abschnitte: zerlegeAbschnitte(rumpf) };
}

function alsText(stand: Stand): string {
  return fuegeKopfAn(stand.innen, setzeZusammen(stand.abschnitte));
}

/** Am Ende der Datei genau ein Zeilenende – nach Einfügen, Verschieben oder Löschen */
function mitEnde(abschnitte: Abschnitt[]): Abschnitt[] {
  const letzter = abschnitte[abschnitte.length - 1];
  if (!letzter || (letzter.zeile + letzter.text).trim() === "") return abschnitte;
  return [...abschnitte.slice(0, -1), { ...letzter, text: letzter.text.replace(/\s*$/, "\n") }];
}

export function DokumentEditor({ text, aendere, art, dateien = [], ordnerName }: Eigenschaften) {
  const [stand, setStand] = useState<Stand>(() => zerlege(text));
  /** Index der Karte, die gerade bearbeitet wird */
  const [offen, setOffen] = useState<number | null>(null);
  const zuletzt = useRef(text);

  useEffect(() => {
    if (text === zuletzt.current) return;
    zuletzt.current = text;
    setStand(zerlege(text));
    setOffen(null);
  }, [text]);

  function uebernimm(neu: Stand) {
    const neuerText = alsText(neu);
    zuletzt.current = neuerText;
    setStand(neu);
    aendere(neuerText);
  }

  function setzeAbschnitte(abschnitte: Abschnitt[], umgestellt = false) {
    uebernimm({ ...stand, abschnitte: umgestellt ? mitEnde(ordne(abschnitte)) : abschnitte });
  }

  const felder = felderFuer(art);
  const vorlagen = abschnitteFuer(art, dateien);
  const [einleitung, ...abschnitte] = stand.abschnitte;
  const vorhanden = new Set(abschnitte.map((a) => a.titel.trim().toLowerCase()));
  const einleitungZeigen = offen === 0 || einleitung.text.trim() !== "";
  const zeilen = alsText(stand).split("\n").length;

  function fuegeEin(titel: string, inhalt: string) {
    const liste = [...stand.abschnitte, neuerAbschnitt(titel, inhalt)];
    setzeAbschnitte(liste, true);
    setOffen(liste.length - 1);
  }

  function verschiebe(index: number, richtung: -1 | 1) {
    const liste = [...stand.abschnitte];
    [liste[index], liste[index + richtung]] = [liste[index + richtung], liste[index]];
    setzeAbschnitte(liste, true);
    setOffen(null);
  }

  function karte(abschnitt: Abschnitt, index: number) {
    return (
      <AbschnittKarte
        // Der Index als Schlüssel: Karten haben keine eigene Kennung, und beim Verschieben wird ohnehin geschlossen
        key={index}
        abschnitt={abschnitt}
        hinweis={abschnitt.ebene === 0 ? null : hinweisZu(abschnitt.titel, vorlagen)}
        bearbeiten={offen === index}
        setzeBearbeiten={(an) => setOffen(an ? index : null)}
        aendere={(titel, inhalt, ebene) => {
          const liste = [...stand.abschnitte];
          liste[index] = aendereAbschnitt(abschnitt, titel, inhalt, ebene);
          setzeAbschnitte(liste);
        }}
        loesche={() => {
          const liste = index === 0 ? [{ ...einleitung, text: "" }, ...abschnitte] : stand.abschnitte.filter((_a, i) => i !== index);
          setzeAbschnitte(liste, true);
          setOffen(null);
        }}
        hoch={index > 1 ? () => verschiebe(index, -1) : undefined}
        runter={index > 0 && index < stand.abschnitte.length - 1 ? () => verschiebe(index, 1) : undefined}
      />
    );
  }

  return (
    <div className="dokument-editor">
      {(felder.length > 0 || stand.innen !== null) && (
        <section className="kopf-bereich">
          <h3>Kopf</h3>
          <KopfFelder innen={stand.innen} felder={felder} aendere={(innen) => uebernimm({ ...stand, innen })} ordnerName={ordnerName} />
        </section>
      )}

      <section className="abschnitte">
        <h3>Inhalt</h3>
        {einleitungZeigen && karte(einleitung, 0)}
        {abschnitte.map((a, i) => karte(a, i + 1))}
        {abschnitte.length === 0 && !einleitungZeigen && <p className="leer">Noch kein Inhalt – füge unten einen Abschnitt hinzu.</p>}
      </section>

      <section className="baustein-leiste">
        <span className="baustein-titel">
          <Zeichen name="plus" groesse={14} /> Abschnitt hinzufügen
        </span>
        <div className="bausteine">
          {vorlagen.map((v) => (
            <button
              key={v.titel}
              type="button"
              className={`baustein${vorhanden.has(v.titel.toLowerCase()) ? " schon-da" : ""}`}
              title={`${v.hinweis}${vorhanden.has(v.titel.toLowerCase()) ? " (gibt es schon)" : ""}`}
              onClick={() => fuegeEin(v.titel, v.text)}
            >
              {v.titel}
            </button>
          ))}
          <button type="button" className="baustein leer-baustein" onClick={() => fuegeEin("Neuer Abschnitt", "")}>
            Leerer Abschnitt
          </button>
          {!einleitungZeigen && (
            <button type="button" className="baustein leer-baustein" onClick={() => setOffen(0)} title="Text vor dem ersten Abschnitt">
              Einleitung
            </button>
          )}
        </div>
        {art === "skill" && zeilen > 500 && (
          <p className="kopf-warnung">Die SKILL.md hat {zeilen} Zeilen. Empfohlen sind unter 500 – Details besser nach references/ auslagern.</p>
        )}
      </section>
    </div>
  );
}
