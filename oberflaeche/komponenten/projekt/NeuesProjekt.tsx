// Neues Projekt anlegen: Name, Beschreibung (Links zu Confluence, Jira – E-131), optional Instructions für alle
// Agenten im Projekt und gleich Dateien (Quellen). Die App legt daraus den Projektordner mit PROJEKT.md und den
// übrigen Gedächtnis-Dateien an.
import { useState } from "react";
import * as api from "../../api.ts";
import { alsBase64, groessenText, istPdf, maxDateiBytes, pdfMeldung } from "../../dateien-lesen.ts";
import { Zeichen } from "../Zeichen.tsx";

interface Eigenschaften {
  angelegt: (id: string) => void;
}

export function NeuesProjekt({ angelegt }: Eigenschaften) {
  const [name, setName] = useState("");
  const [beschreibung, setBeschreibung] = useState("");
  const [instructions, setInstructions] = useState<string | null>(null);
  const [dateien, setDateien] = useState<File[]>([]);
  const [fehler, setFehler] = useState<string | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [ziehen, setZiehen] = useState(false);

  function nimmDateien(neu: File[]) {
    if (neu.some(istPdf)) setFehler(pdfMeldung);
    const zuGross = neu.filter((d) => d.size > maxDateiBytes);
    if (zuGross.length > 0) setFehler(`Zu groß (höchstens 25 MB): ${zuGross.map((d) => d.name).join(", ")}`);
    setDateien((bisher) => [...bisher, ...neu.filter((d) => !istPdf(d) && d.size <= maxDateiBytes)]);
  }

  async function lege() {
    setFehler(null);
    setBeschaeftigt(true);
    try {
      const projekt = await api.legeProjektAn({ name, beschreibung, instructions: instructions ?? "" });
      // Danach die Dateien; scheitert hier etwas, gibt es das Projekt trotzdem – dann auf der Projektseite nachholen
      try {
        for (let i = 0; i < dateien.length; i += 10) await api.ladeQuellenHoch(projekt.id, await Promise.all(dateien.slice(i, i + 10).map(alsBase64)));
      } catch (e) {
        alert(`Das Projekt ist angelegt, aber nicht alle Dateien kamen an: ${(e as Error).message}`);
      }
      angelegt(projekt.id);
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  return (
    <section className="projekt-neu">
      <form
        className={`projekt-neu-karte${ziehen ? " ziehen" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          void lege();
        }}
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
          nimmDateien([...e.dataTransfer.files]);
        }}
      >
        <h1>Neues Projekt</h1>
        {fehler && (
          <div className="fehlerleiste" onClick={() => setFehler(null)}>
            {fehler}
          </div>
        )}
        <input className="projekt-neu-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Name" />
        <textarea
          className="projekt-neu-text"
          rows={4}
          value={beschreibung}
          onChange={(e) => setBeschreibung(e.target.value)}
          placeholder="Worum geht es? Links zu Confluence oder Jira"
          title="Steht am Anfang von PROJEKT.md und im Kontext jedes Agenten"
        />
        {instructions !== null && (
          <textarea
            className="projekt-neu-text"
            rows={4}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Instructions für alle Agenten im Projekt, z. B. Paket, Namensraum, Stil"
            autoFocus
          />
        )}

        {dateien.length > 0 && (
          <div className="projekt-neu-dateien">
            {dateien.map((d, i) => (
              <span key={`${d.name}-${i}`} className="anhang-marke" title={groessenText(d.size)}>
                <Zeichen name="bueroklammer" groesse={12} />
                {d.name}
                <button type="button" className="anhang-weg" onClick={() => setDateien((liste) => liste.filter((_, j) => j !== i))} title="Entfernen" aria-label={`${d.name} entfernen`}>
                  <Zeichen name="kreuz" groesse={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="projekt-neu-fuss">
          <label className="knopf-symbol gross" title="Dateien hinzufügen (oder hierher ziehen) – Spezifikationen, Mails, Excel …, keine PDFs">
            <Zeichen name="bueroklammer" groesse={16} />
            <input
              type="file"
              multiple
              hidden
              onChange={(e) => {
                nimmDateien([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </label>
          {instructions === null && (
            <button type="button" className="knopf-symbol gross" onClick={() => setInstructions("")} title="Instructions für alle Agenten im Projekt">
              <Zeichen name="schild" groesse={16} />
            </button>
          )}
          <span className="leiste-luecke" />
          <button type="submit" className="knopf haupt" disabled={beschaeftigt || !name.trim()}>
            {beschaeftigt ? "Lege an …" : "Anlegen"}
          </button>
        </div>
      </form>
    </section>
  );
}
