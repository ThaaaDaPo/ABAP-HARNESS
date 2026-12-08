// Eigenschaften des ganzen Workflows (wenn kein Baustein gewählt ist): Name, Beschreibung, Aktiv und
// die Grenzen eines Laufs. Wie er startet, steht im Start-Baustein; was er abfragt, im Input.
import { useBuilder } from "./BuilderKontext.tsx";

export function WorkflowEigenschaften() {
  const { definition: d, aendere } = useBuilder();
  const setze = (neu: Partial<typeof d>) => aendere((alt) => ({ ...alt, ...neu }));

  return (
    <div className="formular eigenschaften-inhalt">
      <h3>Workflow</h3>
      <label>
        Name
        <input value={d.name} onChange={(e) => setze({ name: e.target.value })} />
      </label>
      <label>
        Beschreibung
        <textarea rows={3} value={d.beschreibung} onChange={(e) => setze({ beschreibung: e.target.value })} />
        <span className="hinweis">Liest auch ein Agent, um zu entscheiden, ob der Workflow passt.</span>
      </label>
      <label className="haken-zeile">
        <input type="checkbox" checked={d.aktiv} onChange={(e) => setze({ aktiv: e.target.checked })} /> Aktiv
        <span className="hinweis"> – inaktiv: kein Zeitplan, kein Start durch Agenten; manuell weiter möglich</span>
      </label>
      <fieldset className="feld">
        <legend className="feld-titel">Grenzen eines Laufs</legend>
        <div className="zeile-klein">
          <label>
            Credit-Limit
            <input type="number" min={0.01} step="any" value={d.einstellungen.creditLimit} onChange={(e) => setze({ einstellungen: { ...d.einstellungen, creditLimit: Number(e.target.value) } })} />
          </label>
          <label>
            Höchstdauer (min)
            <input type="number" min={0} value={d.einstellungen.zeitlimitMinuten} onChange={(e) => setze({ einstellungen: { ...d.einstellungen, zeitlimitMinuten: Math.max(0, Number(e.target.value)) } })} />
          </label>
        </div>
        <span className="hinweis">Höchstdauer 0 = ohne. Wird eine Grenze erreicht, bricht der Lauf kontrolliert ab.</span>
      </fieldset>
      <p className="hinweis">
        So entsteht ein Workflow: Start → (Input) → Agent oder Orchestrator → Output. Bausteine links anklicken oder auf die Fläche ziehen, mit dem Punkt rechts am Baustein
        verbinden. Der Mensch beschreibt das Ziel, die KI organisiert den Weg, Freigaben behält die Plattform.
      </p>
    </div>
  );
}
