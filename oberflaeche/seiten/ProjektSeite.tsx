// Projektseite (seit 2026-12-10). Links: Übersicht, das Gedächtnis (Markdown-Dateien, die Agenten und David
// pflegen) und die Quellen (hochgeladen, nur lesen). Rechts die Übersicht – Beschreibung, Instructions,
// Chats, was die Agenten bekommen – oder die gewählte Datei.
// Ohne projektId: neues Projekt anlegen.
import { useCallback, useEffect, useState } from "react";
import type { ProjektAnsicht } from "../../gemeinsam/projekt.ts";
import type { Aufgabe } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { alsBase64, istPdf, maxDateiBytes, pdfMeldung } from "../dateien-lesen.ts";
import { NeuesProjekt } from "../komponenten/projekt/NeuesProjekt.tsx";
import { ProjektDateiAnsicht } from "../komponenten/projekt/ProjektDateiAnsicht.tsx";
import { ProjektUebersicht } from "../komponenten/projekt/ProjektUebersicht.tsx";
import { useUebersicht } from "../live/useUebersicht.ts";

interface Eigenschaften {
  projektId: string | null;
  /** Die Chats des Projekts (ohne Unter-Chats) */
  chats: Aufgabe[];
  angelegt: (id: string) => void;
  geloescht: () => void;
  zeigeChat: (id: string) => void;
  neuerChat: (projektId: string) => void;
}

export function ProjektSeite({ projektId, chats, angelegt, geloescht, zeigeChat, neuerChat }: Eigenschaften) {
  const [ansicht, setAnsicht] = useState<ProjektAnsicht | null>(null);
  /** Gewählte Datei; null = Übersicht */
  const [pfad, setPfad] = useState<string | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laedtHoch, setLaedtHoch] = useState(false);

  const lade = useCallback(() => {
    if (projektId) api.holeProjekt(projektId).then(setAnsicht).catch((e) => setFehler(e.message));
  }, [projektId]);
  useEffect(lade, [lade]);
  // Schreibt ein Agent ins Gedächtnis, steht es hier gleich
  useUebersicht("projekte", (ereignis) => {
    if (!ereignis || ereignis.bereich !== "projekte" || !ereignis.id || ereignis.id === projektId) lade();
  });

  if (!projektId) return <NeuesProjekt angelegt={angelegt} />;
  if (!ansicht) return <section className="detail">{fehler ? <div className="fehlerleiste">{fehler}</div> : <div className="leer mitte">Lädt …</div>}</section>;

  const gedaechtnis = ansicht.dateien.filter((d) => d.art === "gedaechtnis");
  const quellen = ansicht.dateien.filter((d) => d.art === "quelle");
  const datei = ansicht.dateien.find((d) => d.pfad === pfad) ?? null;

  async function neueNotiz() {
    const name = prompt("Name der Notiz (wird zu notizen/<name>.md):");
    const sauber = name?.trim().replace(/\.md$/i, "").replace(/[\\/:*?"<>|]/g, "-");
    if (!sauber || !projektId) return;
    try {
      await api.speichereProjektDatei(projektId, `notizen/${sauber}.md`, `# ${name!.trim()}\n\n`);
      lade();
      setPfad(`notizen/${sauber}.md`);
    } catch (e) {
      setFehler((e as Error).message);
    }
  }

  async function ladeHoch(liste: FileList | null) {
    if (!projektId) return;
    const dateien = [...(liste ?? [])];
    if (dateien.some(istPdf)) setFehler(pdfMeldung);
    const passend = dateien.filter((d) => !istPdf(d) && d.size <= maxDateiBytes);
    if (passend.length < dateien.filter((d) => !istPdf(d)).length) setFehler("Dateien über 25 MB nimmt die App nicht an.");
    setLaedtHoch(true);
    try {
      for (let i = 0; i < passend.length; i += 10) await api.ladeQuellenHoch(projektId, await Promise.all(passend.slice(i, i + 10).map(alsBase64)));
      lade();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setLaedtHoch(false);
    }
  }

  async function loescheProjekt() {
    if (!projektId || !ansicht) return;
    const anzahl = chats.length;
    if (!confirm(`Projekt „${ansicht.projekt.name}“ löschen? Mit ihm gehen ${anzahl} Chat${anzahl === 1 ? "" : "s"}, das Gedächtnis und die Quellen verloren.`)) return;
    try {
      await api.loescheProjekt(projektId);
      geloescht();
    } catch (e) {
      setFehler((e as Error).message);
    }
  }

  return (
    <div className="zweispaltig">
      <aside className="seiten-liste">
        <button className={pfad === null ? "listen-eintrag aktiv" : "listen-eintrag"} onClick={() => setPfad(null)}>
          <span className="chat-titel">Übersicht</span>
        </button>

        <div className="listen-titel">Gedächtnis</div>
        {gedaechtnis.map((d) => (
          <button key={d.pfad} className={d.pfad === pfad ? "listen-eintrag aktiv" : "listen-eintrag"} onClick={() => setPfad(d.pfad)} title={d.pfad}>
            <span className="chat-titel">{d.pfad}</span>
          </button>
        ))}
        <button className="knopf-klein liste-knopf" onClick={() => void neueNotiz()}>
          + Notiz
        </button>

        <div className="listen-titel">Quellen</div>
        {quellen.length === 0 && <p className="leer projekt-leer">Noch keine.</p>}
        {quellen.map((d) => (
          <button key={d.pfad} className={d.pfad === pfad ? "listen-eintrag aktiv" : "listen-eintrag"} onClick={() => setPfad(d.pfad)} title={d.pfad}>
            <span className="chat-titel">{d.pfad.replace(/^quellen\//, "")}</span>
          </button>
        ))}
        <label className="knopf-klein liste-knopf datei-knopf">
          {laedtHoch ? "Lädt hoch …" : "+ Dateien"}
          <input type="file" multiple hidden disabled={laedtHoch} onChange={(e) => void ladeHoch(e.target.files).then(() => (e.target.value = ""))} />
        </label>
      </aside>

      <section className="detail breit">
        {fehler && (
          <div className="fehlerleiste" onClick={() => setFehler(null)}>
            {fehler}
          </div>
        )}
        {datei ? (
          <ProjektDateiAnsicht
            key={datei.pfad}
            projektId={projektId}
            datei={datei}
            geaendert={lade}
            geloescht={() => {
              setPfad(null);
              lade();
            }}
          />
        ) : (
          <ProjektUebersicht
            ansicht={ansicht}
            chats={chats}
            geaendert={lade}
            loesche={() => void loescheProjekt()}
            zeigeChat={zeigeChat}
            neuerChat={() => neuerChat(projektId)}
          />
        )}
      </section>
    </div>
  );
}
