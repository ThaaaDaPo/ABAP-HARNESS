// Fragedialog (E-110): Die Rückfrage des Agenten mit bis zu vier Fragen, je mit Vorschlägen zum Anklicken und
// einem Feld für eine eigene Antwort. Abgeschickt wird alles zusammen als ein Text – der Agent bekommt ihn als
// Ergebnis seines Aufrufs. Im Chat steht er als eigene Karte, im Postfach und in der Lauf-Ansicht eines Workflows
// eingebettet in den Eintrag (ohne Rahmen und Kopf, die Karte hat beides schon).
// „Nicht beantworten“ bricht nichts ab – der Agent macht ohne Antwort weiter (E-158).
import { useState } from "react";
import type { DialogFrage, PostfachEintrag } from "../../../gemeinsam/typen.ts";
import { Zeichen } from "../Zeichen.tsx";

interface Eigenschaften {
  eintrag: PostfachEintrag;
  antworten: (text: string) => void;
  verwerfen: () => void;
  beschaeftigt: boolean;
  /** In einer Postfach-Karte: ohne eigenen Rahmen und Kopf */
  eingebettet?: boolean;
}

/** Fragen aus den Argumenten; ältere Rückfragen haben nur `frage` */
export function fragenAus(eintrag: PostfachEintrag): DialogFrage[] {
  const argumente = eintrag.argumente as { frage?: string; fragen?: DialogFrage[] } | null;
  if (Array.isArray(argumente?.fragen) && argumente.fragen.length > 0) return argumente.fragen;
  return [{ frage: String(argumente?.frage ?? "") }];
}

export function FrageDialog({ eintrag, antworten, verwerfen, beschaeftigt, eingebettet = false }: Eigenschaften) {
  const fragen = fragenAus(eintrag);
  const [gewaehlt, setGewaehlt] = useState<string[][]>(() => fragen.map(() => []));
  const [eigen, setEigen] = useState<string[]>(() => fragen.map(() => ""));

  function waehle(f: number, option: string) {
    setGewaehlt((alt) =>
      alt.map((liste, i) => {
        if (i !== f) return liste;
        if (fragen[f].mehrfach) return liste.includes(option) ? liste.filter((o) => o !== option) : [...liste, option];
        return liste[0] === option ? [] : [option];
      }),
    );
  }

  /** Antwort je Frage: gewählte Vorschläge und eigener Text */
  const antwortJeFrage = fragen.map((_, i) => [...gewaehlt[i], eigen[i].trim()].filter(Boolean).join("; "));
  const vollstaendig = antwortJeFrage.some(Boolean);

  function schicke() {
    if (!vollstaendig) return;
    const text =
      fragen.length === 1
        ? antwortJeFrage[0]
        : fragen.map((f, i) => `${i + 1}. ${f.frage}\n→ ${antwortJeFrage[i] || "(keine Angabe)"}`).join("\n");
    antworten(text);
  }

  return (
    <div className={eingebettet ? "frage-dialog eingebettet" : "frage-dialog"} role="dialog" aria-label="Rückfrage des Agenten">
      {!eingebettet && (
        <div className="frage-kopf">
          <Zeichen name="frage" groesse={15} />
          <span>Der Agent hat {fragen.length === 1 ? "eine Frage" : `${fragen.length} Fragen`}</span>
        </div>
      )}

      {fragen.map((f, i) => (
        <div key={i} className="frage">
          <div className="frage-text">{f.frage}</div>
          {f.optionen && f.optionen.length > 0 && (
            <div className="frage-optionen" role={f.mehrfach ? "group" : "radiogroup"}>
              {f.optionen.map((option) => {
                const an = gewaehlt[i].includes(option);
                return (
                  <button
                    key={option}
                    className={`frage-option${an ? " an" : ""}`}
                    onClick={() => waehle(i, option)}
                    role={f.mehrfach ? "checkbox" : "radio"}
                    aria-checked={an}
                    disabled={beschaeftigt}
                  >
                    <span className={`frage-haken${f.mehrfach ? " eckig" : ""}`}>{an && <Zeichen name="haken" groesse={11} />}</span>
                    {option}
                  </button>
                );
              })}
            </div>
          )}
          <input
            className="frage-eigen"
            value={eigen[i]}
            placeholder={f.optionen?.length ? "Oder eigene Antwort …" : "Deine Antwort …"}
            onChange={(e) => setEigen((alt) => alt.map((t, j) => (j === i ? e.target.value : t)))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                schicke();
              }
            }}
            disabled={beschaeftigt}
          />
        </div>
      ))}

      <div className="frage-fuss">
        <button className="knopf leise" onClick={verwerfen} disabled={beschaeftigt} title="Der Agent macht ohne Antwort weiter">
          Nicht beantworten
        </button>
        <button className="knopf haupt" onClick={schicke} disabled={!vollstaendig || beschaeftigt}>
          {beschaeftigt ? "Wird gesendet …" : "Antworten"}
        </button>
      </div>
    </div>
  );
}
