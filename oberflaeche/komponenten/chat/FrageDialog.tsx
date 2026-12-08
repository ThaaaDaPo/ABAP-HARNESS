// Fragedialog im Chat (E-110): Die Rückfrage des Agenten mit bis zu vier Fragen, je mit Vorschlägen zum
// Anklicken und einem Feld für eine eigene Antwort. Abgeschickt wird alles zusammen als ein Text – der
// Agent bekommt ihn als Ergebnis seines Aufrufs. Antworten geht weiterhin auch über das Eingabefeld.
import { useState } from "react";
import type { DialogFrage, PostfachEintrag } from "../../../gemeinsam/typen.ts";
import { Zeichen } from "../Zeichen.tsx";

interface Eigenschaften {
  eintrag: PostfachEintrag;
  antworten: (text: string) => void;
  verwerfen: () => void;
  beschaeftigt: boolean;
}

/** Fragen aus den Argumenten; ältere Rückfragen haben nur `frage` */
function fragenAus(eintrag: PostfachEintrag): DialogFrage[] {
  const argumente = eintrag.argumente as { frage?: string; fragen?: DialogFrage[] } | null;
  if (Array.isArray(argumente?.fragen) && argumente.fragen.length > 0) return argumente.fragen;
  return [{ frage: String(argumente?.frage ?? "") }];
}

export function FrageDialog({ eintrag, antworten, verwerfen, beschaeftigt }: Eigenschaften) {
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

  // Im Workflow bzw. bei einem beauftragten Agenten bricht Verwerfen nichts ab – er macht ohne Antwort weiter
  const ausWorkflow = eintrag.workflowLauf !== null;
  const verwerfenFrage = ausWorkflow
    ? "Nicht beantworten? Der Agent macht ohne Antwort weiter."
    : "Rückfrage verwerfen? Der Agent bricht die Aufgabe dann ab.";

  return (
    <div className="frage-dialog" role="dialog" aria-label="Rückfrage des Agenten">
      <div className="frage-kopf">
        <Zeichen name="frage" groesse={15} />
        <span>Der Agent hat {fragen.length === 1 ? "eine Frage" : `${fragen.length} Fragen`}</span>
      </div>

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
        <button className="knopf leise" onClick={() => confirm(verwerfenFrage) && verwerfen()} disabled={beschaeftigt}>
          {ausWorkflow ? "Nicht beantworten" : "Verwerfen"}
        </button>
        <button className="knopf haupt" onClick={schicke} disabled={!vollstaendig || beschaeftigt}>
          {beschaeftigt ? "Wird gesendet …" : "Antworten"}
        </button>
      </div>
    </div>
  );
}
