// Leiste rechts auf der Projektseite (E-175), gebaut wie die Spalte im Chat: das Gedächtnis (Markdown, das
// Agenten und David pflegen), Notizen, Quellen (hochgeladen, nur lesen) und das Projekt selbst (Instructions,
// was die Agenten mitbekommen). Ein Klick öffnet die Datei in der Mitte. Dateien lassen sich auf die Leiste ziehen.
import { useState } from "react";
import { hauptDatei, type ProjektAnsicht, type ProjektDatei } from "../../../gemeinsam/projekt.ts";
import { groessenText } from "../../dateien-lesen.ts";
import { Zeichen, type ZeichenName } from "../Zeichen.tsx";

/** Was in der Mitte steht */
export type ProjektInhalt = { art: "uebersicht" } | { art: "bearbeiten" } | { art: "kontext" } | { art: "datei"; pfad: string };

interface Eigenschaften {
  ansicht: ProjektAnsicht;
  inhalt: ProjektInhalt;
  zeige: (inhalt: ProjektInhalt) => void;
  neueNotiz: () => void;
  ladeHoch: (dateien: File[]) => void;
  laedtHoch: boolean;
}

const name = (pfad: string) => pfad.split("/").at(-1) ?? pfad;

function Abschnitt({ titel, anzahl, knopf, children }: { titel: string; anzahl?: number; knopf?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="spalte-abschnitt">
      <h3>
        {titel}
        {anzahl !== undefined && anzahl > 0 && <span className="spalte-anzahl">{anzahl}</span>}
        {knopf && <span className="spalte-knopf">{knopf}</span>}
      </h3>
      {children}
    </section>
  );
}

function Zeile({ zeichen, text, zusatz, titel, aktiv, klick }: { zeichen: ZeichenName; text: string; zusatz?: React.ReactNode; titel?: string; aktiv: boolean; klick: () => void }) {
  return (
    <button className={`spalte-zeile${aktiv ? " aktiv" : ""}`} onClick={klick} title={titel}>
      <Zeichen name={zeichen} groesse={14} />
      <span className="spalte-name">{text}</span>
      {zusatz && <span className="spalte-zusatz leise">{zusatz}</span>}
    </button>
  );
}

/** PROJEKT.md zuerst, dann die übrigen festen Dateien */
function sortiert(dateien: ProjektDatei[]): ProjektDatei[] {
  return [...dateien].sort((a, b) => Number(b.pfad === hauptDatei) - Number(a.pfad === hauptDatei) || a.pfad.localeCompare(b.pfad));
}

export function ProjektSpalte({ ansicht, inhalt, zeige, neueNotiz, ladeHoch, laedtHoch }: Eigenschaften) {
  const [ziehen, setZiehen] = useState(false);
  const gedaechtnis = sortiert(ansicht.dateien.filter((d) => d.art === "gedaechtnis" && !d.pfad.startsWith("notizen/")));
  const notizen = ansicht.dateien.filter((d) => d.art === "gedaechtnis" && d.pfad.startsWith("notizen/"));
  const quellen = ansicht.dateien.filter((d) => d.art === "quelle");
  const offen = inhalt.art === "datei" ? inhalt.pfad : null;
  const datei = (d: ProjektDatei, zeichen: ZeichenName, zusatz?: React.ReactNode) => (
    <Zeile key={d.pfad} zeichen={zeichen} text={name(d.pfad)} titel={d.pfad} zusatz={zusatz} aktiv={offen === d.pfad} klick={() => zeige({ art: "datei", pfad: d.pfad })} />
  );

  return (
    <aside
      className={`chat-spalte projekt-spalte${ziehen ? " ziehen" : ""}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setZiehen(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setZiehen(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setZiehen(false);
        ladeHoch([...e.dataTransfer.files]);
      }}
    >
      <Abschnitt titel="Gedächtnis">{gedaechtnis.map((d) => datei(d, "buch"))}</Abschnitt>

      <Abschnitt
        titel="Notizen"
        anzahl={notizen.length}
        knopf={
          <button className="knopf-symbol" onClick={neueNotiz} title="Neue Notiz">
            <Zeichen name="plus" groesse={13} />
          </button>
        }
      >
        {notizen.map((d) => datei(d, "datei"))}
      </Abschnitt>

      <Abschnitt
        titel="Quellen"
        anzahl={quellen.length}
        knopf={
          <label className={`knopf-symbol${laedtHoch ? " laedt" : ""}`} title={laedtHoch ? "Lädt hoch …" : "Dateien hochladen (oder hierher ziehen)"}>
            {laedtHoch ? <span className="kreisel klein" /> : <Zeichen name="hochladen" groesse={13} />}
            <input
              type="file"
              multiple
              hidden
              disabled={laedtHoch}
              onChange={(e) => {
                ladeHoch([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </label>
        }
      >
        {quellen.length === 0 && <p className="leise-text spalte-leer">Dateien hierher ziehen</p>}
        {quellen.map((d) => datei(d, "bueroklammer", groessenText(d.groesse)))}
      </Abschnitt>

      <Abschnitt titel="Projekt">
        <Zeile
          zeichen="schild"
          text="Instructions"
          titel="Gelten für alle Agenten im Projekt"
          zusatz={ansicht.projekt.instructions ? undefined : "leer"}
          aktiv={inhalt.art === "bearbeiten"}
          klick={() => zeige({ art: "bearbeiten" })}
        />
        <Zeile zeichen="info" text="Kontext der Agenten" titel="Was jeder Agent im Projekt zusätzlich bekommt" aktiv={inhalt.art === "kontext"} klick={() => zeige({ art: "kontext" })} />
      </Abschnitt>
    </aside>
  );
}
