// Eigenschaften des gewählten Bausteins: Name, Prüfhinweise, die Konfiguration je Typ und eine Notiz.
import { bausteine } from "../../../gemeinsam/workflow/bausteine.ts";
import type { Befund, Knoten } from "../../../gemeinsam/workflow/typen.ts";
import { useBuilder } from "./BuilderKontext.tsx";
import { AgentKonfig } from "./konfig/AgentKonfig.tsx";
import { InputKonfig } from "./konfig/InputKonfig.tsx";
import { OrchestratorKonfig } from "./konfig/OrchestratorKonfig.tsx";
import { OutputKonfig } from "./konfig/OutputKonfig.tsx";
import { StartKonfig } from "./konfig/StartKonfig.tsx";

interface Eigenschaften {
  knoten: Knoten;
  befunde: Befund[];
  dupliziere: () => void;
  loesche: () => void;
}

export function KnotenEigenschaften({ knoten, befunde, dupliziere, loesche }: Eigenschaften) {
  const { aendereKnoten } = useBuilder();
  const setze = (neu: Partial<Knoten>) => aendereKnoten(knoten.id, (k) => ({ ...k, ...neu }) as Knoten);
  const konfiguriere = (konfiguration: Knoten["konfiguration"]) => setze({ konfiguration } as Partial<Knoten>);

  return (
    <div className="formular eigenschaften-inhalt">
      <div className="eigenschaften-kopf">
        <span className={`schritt-art typ-${knoten.typ}`}>{bausteine[knoten.typ].titel}</span>
        <code className="hinweis">{knoten.id}</code>
      </div>
      <label>
        Name
        <input value={knoten.name} onChange={(e) => setze({ name: e.target.value })} />
      </label>
      <p className="hinweis">{bausteine[knoten.typ].erklaerung}</p>
      {befunde.map((b, i) => (
        <div key={i} className={b.schwere === "fehler" ? "fehlerleiste-klein" : "warnleiste-klein"}>
          {b.text}
        </div>
      ))}

      {knoten.typ === "start" && <StartKonfig knoten={knoten} setze={konfiguriere} />}
      {knoten.typ === "input" && <InputKonfig knoten={knoten} setze={konfiguriere} />}
      {knoten.typ === "agent" && <AgentKonfig knoten={knoten} setze={konfiguriere} />}
      {knoten.typ === "orchestrator" && <OrchestratorKonfig knoten={knoten} setze={konfiguriere} />}
      {knoten.typ === "output" && <OutputKonfig knoten={knoten} setze={konfiguriere} />}

      <label>
        Notiz
        <textarea rows={2} value={knoten.notiz ?? ""} placeholder="Für Menschen, wird nicht ausgeführt" onChange={(e) => setze({ notiz: e.target.value || undefined })} />
      </label>
      {knoten.typ !== "start" && (
        <div className="knopfreihe">
          <button className="knopf-klein" onClick={dupliziere}>
            Duplizieren
          </button>
          <button className="knopf-klein" onClick={loesche}>
            Löschen
          </button>
        </div>
      )}
    </div>
  );
}
