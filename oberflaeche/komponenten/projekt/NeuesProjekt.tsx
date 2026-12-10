// Neues Projekt anlegen: Name, Beschreibung, Instructions für alle Agenten im Projekt, dazu gleich Dateien
// (Quellen). Links (Confluence, Jira) kommen in die Beschreibung (E-131). Die App legt daraus den Projektordner mit PROJEKT.md und den übrigen Gedächtnis-Dateien an.
import { useState } from "react";
import * as api from "../../api.ts";
import { alsBase64, istPdf, maxDateiBytes, pdfMeldung } from "../../dateien-lesen.ts";

interface Eigenschaften {
  angelegt: (id: string) => void;
}

export function NeuesProjekt({ angelegt }: Eigenschaften) {
  const [name, setName] = useState("");
  const [beschreibung, setBeschreibung] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dateien, setDateien] = useState<File[]>([]);
  const [fehler, setFehler] = useState<string | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);

  function nimmDateien(liste: FileList | null) {
    const neu = [...(liste ?? [])];
    if (neu.some(istPdf)) setFehler(pdfMeldung);
    const zuGross = neu.filter((d) => d.size > maxDateiBytes);
    if (zuGross.length > 0) setFehler(`Zu groß (höchstens 25 MB): ${zuGross.map((d) => d.name).join(", ")}`);
    setDateien((bisher) => [...bisher, ...neu.filter((d) => !istPdf(d) && d.size <= maxDateiBytes)]);
  }

  async function lege() {
    setFehler(null);
    setBeschaeftigt(true);
    try {
      const projekt = await api.legeProjektAn({ name, beschreibung, instructions });
      // Danach die Dateien; scheitert hier etwas, gibt es das Projekt trotzdem – dann auf der Projektseite nachholen
      try {
        for (let i = 0; i < dateien.length; i += 10) await api.ladeQuellenHoch(projekt.id, await Promise.all(dateien.slice(i, i + 10).map(alsBase64)));
      } catch (e) {
        alert(`Das Projekt ist angelegt, aber nicht alles kam an: ${(e as Error).message}\nBitte auf der Projektseite nachholen.`);
      }
      angelegt(projekt.id);
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  return (
    <section className="detail">
      <h2>Neues Projekt</h2>
      <p className="hinweis">
        Ein Projekt ist ein Thema mit eigenen Chats. Was entschieden ist, was offen ist und wie der Stand ist, steht in Markdown-Dateien des Projekts –
        jeder Chat darin kennt es, ohne dass du es neu erklärst. So bleiben Chats kurz.
      </p>
      {fehler && <div className="fehlerleiste" onClick={() => setFehler(null)}>{fehler}</div>}
      <form
        className="formular"
        onSubmit={(e) => {
          e.preventDefault();
          void lege();
        }}
      >
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="z. B. Rechnungsprüfung Z-Report" />
        </label>
        <label>
          Beschreibung
          <span className="hinweis">
            Worum es geht, gern mit Links zu Confluence oder Jira. Steht am Anfang von PROJEKT.md und im Kontext jedes Agenten – was der Agent
            unter einem Link findet, hält er im Gedächtnis fest.
          </span>
          <textarea className="lesbar" rows={4} value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} />
        </label>
        <label>
          Instructions für das Projekt (optional)
          <span className="hinweis">Gelten für alle Agenten, die im Projekt arbeiten – zusätzlich zu ihren eigenen, z. B. Paket, Namensraum, Stil.</span>
          <textarea rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
        </label>

        <div className="feld">
          <span className="feld-titel">Dateien</span>
          <span className="hinweis">Spezifikationen, Mails, Excel … (keine PDFs). Text aus Word, Excel, PowerPoint liest die App aus. Die Agenten lesen sie bei Bedarf.</span>
          <input type="file" multiple onChange={(e) => nimmDateien(e.target.files)} />
          {dateien.length > 0 && (
            <ul className="fest-liste">
              {dateien.map((d, i) => (
                <li key={`${d.name}-${i}`}>
                  {d.name}{" "}
                  <button type="button" className="knopf-klein" onClick={() => setDateien((liste) => liste.filter((_, j) => j !== i))}>
                    entfernen
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="knopfreihe">
          <button type="submit" className="knopf haupt" disabled={beschaeftigt || !name.trim()}>
            {beschaeftigt ? "Lege an …" : "Projekt anlegen"}
          </button>
        </div>
      </form>
    </section>
  );
}
