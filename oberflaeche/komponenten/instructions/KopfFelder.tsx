// Der Kopf (Frontmatter) als Formular: je Feld eine Eingabe mit Hinweis, was hineingehört. Was der Editor
// nicht als Feld kennt (z. B. metadata:), steht aufklappbar als Text darunter und bleibt erhalten.
import { useEffect, useState } from "react";
import { kopfMit, kopfOhne, leseKopfWerte, setzeKopfWert } from "../../../gemeinsam/markdown/kopf.ts";
import type { FeldVorlage } from "./vorlagen.ts";

interface Eigenschaften {
  /** Die Zeilen zwischen den ---; null, wenn die Datei (noch) keinen Kopf hat */
  innen: string | null;
  felder: FeldVorlage[];
  aendere: (innen: string | null) => void;
  /** Bei Skills: der Ordnername – name im Kopf soll gleich sein */
  ordnerName?: string;
}

/** Name nach dem Standard für Skills: klein, Ziffern, Bindestriche, nicht am Anfang/Ende, keine doppelten */
const standardName = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function KopfFelder({ innen, felder, aendere, ordnerName }: Eigenschaften) {
  const werte = leseKopfWerte(innen);
  const bekannt = felder.map((f) => f.schluessel);
  const uebrige = kopfOhne(innen, bekannt);
  // Eigener Stand beim Tippen, sonst ginge eine neue Zeile am Ende sofort wieder verloren
  const [weitere, setWeitere] = useState(uebrige);
  useEffect(() => {
    setWeitere((bisher) => (bisher.trim() === uebrige ? bisher : uebrige));
  }, [uebrige]);

  function setze(feld: FeldVorlage, wert: string) {
    // Leere optionale Felder fallen aus dem Kopf; Pflichtfelder bleiben (leer) stehen
    aendere(setzeKopfWert(innen ?? "", feld.schluessel, wert === "" && !feld.pflicht ? null : wert));
  }

  function eingabe(feld: FeldVorlage) {
    const wert = werte[feld.schluessel] ?? "";
    const zuLang = feld.max !== undefined && wert.length > feld.max;
    const warnungen: string[] = [];
    if (feld.pflicht && !wert.trim())
      warnungen.push(feld.schluessel === "description" ? "Ohne Beschreibung findet der Agent den Skill nicht." : "Fehlt.");
    if (feld.schluessel === "name" && ordnerName && wert && wert !== ordnerName)
      warnungen.push(`Passt nicht zum Ordner „${ordnerName}“ – „Umbenennen“ gleicht beides an.`);
    if (feld.schluessel === "name" && wert && !standardName.test(wert)) warnungen.push("Nach dem Standard nur a–z, 0–9 und einzelne Bindestriche.");
    if (zuLang) warnungen.push(`Länger als ${feld.max} Zeichen.`);
    return (
      <label key={feld.schluessel} className="kopf-feld">
        <span className="kopf-feld-titel">
          {feld.titel}
          {feld.pflicht && <span className="pflicht">*</span>}
          <code>{feld.schluessel}</code>
          {feld.max !== undefined && (
            <span className={`zeichen-zaehler${zuLang ? " zu-lang" : ""}`}>
              {wert.length} / {feld.max}
            </span>
          )}
        </span>
        {feld.nurLesen ? (
          <input value={wert} readOnly className="nur-lesen" />
        ) : feld.mehrzeilig ? (
          <textarea value={wert} onChange={(e) => setze(feld, e.target.value)} rows={3} placeholder={feld.platzhalter} />
        ) : (
          <input value={wert} onChange={(e) => setze(feld, e.target.value)} placeholder={feld.platzhalter} />
        )}
        <span className="hinweis">{feld.hinweis}</span>
        {warnungen.map((w) => (
          <span key={w} className="kopf-warnung">
            {w}
          </span>
        ))}
      </label>
    );
  }

  // Optionale einzeilige Felder aufklappbar, damit Name und Beschreibung vorn stehen. Offen, wenn beim Öffnen
  // der Datei schon etwas darin steht (die Seite baut den Editor je Datei neu auf).
  const sichtbar = felder.filter((f) => f.pflicht || f.mehrzeilig);
  const optional = felder.filter((f) => !sichtbar.includes(f));
  const [optionalOffen] = useState(() => optional.some((f) => werte[f.schluessel]));

  return (
    <div className="kopf-felder">
      {sichtbar.map(eingabe)}
      {optional.length > 0 && (
        <details className="kopf-weitere" open={optionalOffen}>
          <summary>Optionale Felder: {optional.map((f) => f.titel).join(", ")}</summary>
          <div className="kopf-felder">{optional.map(eingabe)}</div>
        </details>
      )}
      <details className="kopf-weitere">
        <summary>Weitere Angaben im Kopf{uebrige ? ` (${uebrige.split("\n").filter((z) => /^\S/.test(z)).length})` : ""}</summary>
        <span className="hinweis">Alles, was oben kein eigenes Feld hat – als YAML, z. B. metadata: mit eingerückten Zeilen darunter.</span>
        <textarea
          className="code"
          value={weitere}
          onChange={(e) => {
            setWeitere(e.target.value);
            aendere(kopfMit(innen ?? "", bekannt, e.target.value));
          }}
          rows={Math.max(3, weitere.split("\n").length + 1)}
          spellCheck={false}
          placeholder={'metadata:\n  version: "1.0"'}
        />
      </details>
    </div>
  );
}
