// Projektseite (seit 2026-12-10, neu gestaltet E-175). In der Mitte das Projekt mit „Neuer Chat“ und seinen
// Chats – oder, was rechts gewählt ist: eine Datei, die Instructions (Bearbeiten) oder der Kontext der Agenten.
// Rechts die Leiste wie im Chat: Gedächtnis, Notizen, Quellen, Projekt (ProjektSpalte). Knopf oben rechts schaltet sie.
// Ohne projektId: neues Projekt anlegen.
import { useCallback, useEffect, useState } from "react";
import type { ProjektAnsicht } from "../../gemeinsam/projekt.ts";
import type { Aufgabe } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { alsBase64, istPdf, maxDateiBytes, pdfMeldung } from "../dateien-lesen.ts";
import { MehrMenue } from "../komponenten/MehrMenue.tsx";
import { NeuesProjekt } from "../komponenten/projekt/NeuesProjekt.tsx";
import { ProjektDateiAnsicht } from "../komponenten/projekt/ProjektDateiAnsicht.tsx";
import { ProjektSpalte, type ProjektInhalt } from "../komponenten/projekt/ProjektSpalte.tsx";
import { ProjektBearbeiten, ProjektKontext, ProjektUebersicht } from "../komponenten/projekt/ProjektUebersicht.tsx";
import { Zeichen } from "../komponenten/Zeichen.tsx";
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

const spaltenSchluessel = "projekt-spalte";

export function ProjektSeite({ projektId, chats, angelegt, geloescht, zeigeChat, neuerChat }: Eigenschaften) {
  const [ansicht, setAnsicht] = useState<ProjektAnsicht | null>(null);
  const [inhalt, setInhalt] = useState<ProjektInhalt>({ art: "uebersicht" });
  const [fehler, setFehler] = useState<string | null>(null);
  const [laedtHoch, setLaedtHoch] = useState(false);
  // Anfangs offen; zugeklappt bleibt sie zu
  const [spalteOffen, setSpalteOffen] = useState(() => localStorage.getItem(spaltenSchluessel) !== "zu");
  useEffect(() => localStorage.setItem(spaltenSchluessel, spalteOffen ? "offen" : "zu"), [spalteOffen]);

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

  const datei = inhalt.art === "datei" ? (ansicht.dateien.find((d) => d.pfad === inhalt.pfad) ?? null) : null;
  const zurUebersicht = () => setInhalt({ art: "uebersicht" });

  async function neueNotiz() {
    const name = prompt("Name der Notiz:");
    const sauber = name?.trim().replace(/\.md$/i, "").replace(/[\\/:*?"<>|]/g, "-");
    if (!sauber || !projektId) return;
    try {
      await api.speichereProjektDatei(projektId, `notizen/${sauber}.md`, `# ${name!.trim()}\n\n`);
      lade();
      setInhalt({ art: "datei", pfad: `notizen/${sauber}.md` });
    } catch (e) {
      setFehler((e as Error).message);
    }
  }

  async function ladeHoch(dateien: File[]) {
    if (!projektId || dateien.length === 0) return;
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

  // Unter dem Projektnamen im Kopf: wo man gerade ist
  const ort = datei ? datei.pfad : inhalt.art === "bearbeiten" ? "Bearbeiten" : inhalt.art === "kontext" ? "Kontext der Agenten" : null;

  return (
    <div className="chat-rahmen">
      <div className="chat-seite projekt-seite">
        <header className="chat-kopf">
          {ort && (
            <button className="knopf-symbol gross" onClick={zurUebersicht} title="Zur Übersicht" aria-label="Zurück">
              <Zeichen name="pfeilLinks" groesse={16} />
            </button>
          )}
          <button className="projekt-kopf-name" onClick={zurUebersicht} disabled={!ort}>
            <Zeichen name="ordner" groesse={14} />
            <span>{ansicht.projekt.name}</span>
          </button>
          {ort && (
            <>
              <span className="projekt-kopf-trenner">/</span>
              <span className="chat-kopf-titel">{ort}</span>
            </>
          )}
          <span className="leiste-luecke" />
          <MehrMenue
            eintraege={[
              { titel: "Bearbeiten", zeichen: "stift", aktion: () => setInhalt({ art: "bearbeiten" }) },
              { titel: "Neuer Chat", zeichen: "chat", aktion: () => neuerChat(projektId) },
              { titel: "Löschen", zeichen: "papierkorb", aktion: () => void loescheProjekt(), gefaehrlich: true },
            ]}
          />
          <button
            className={`knopf-symbol gross spalten-knopf${spalteOffen ? " offen" : ""}`}
            onClick={() => setSpalteOffen(!spalteOffen)}
            title={spalteOffen ? "Leiste schließen" : "Gedächtnis, Notizen, Quellen"}
          >
            <Zeichen name="spalte" groesse={16} />
          </button>
        </header>

        <div className="projekt-koerper">
          {fehler && (
            <div className="fehlerleiste projekt-mitte-inhalt" onClick={() => setFehler(null)}>
              {fehler}
            </div>
          )}
          {inhalt.art === "datei" && datei && (
            <ProjektDateiAnsicht
              key={datei.pfad}
              projektId={projektId}
              datei={datei}
              geaendert={lade}
              geloescht={() => {
                zurUebersicht();
                lade();
              }}
            />
          )}
          {inhalt.art === "datei" && !datei && <div className="leer mitte">Die Datei gibt es nicht mehr.</div>}
          {inhalt.art === "bearbeiten" && (
            <ProjektBearbeiten
              key={JSON.stringify(ansicht.projekt)}
              ansicht={ansicht}
              abbrechen={zurUebersicht}
              gespeichert={() => {
                lade();
                zurUebersicht();
              }}
            />
          )}
          {inhalt.art === "kontext" && <ProjektKontext ansicht={ansicht} />}
          {inhalt.art === "uebersicht" && <ProjektUebersicht ansicht={ansicht} chats={chats} zeigeChat={zeigeChat} neuerChat={() => neuerChat(projektId)} />}
        </div>
      </div>
      {spalteOffen && <ProjektSpalte ansicht={ansicht} inhalt={inhalt} zeige={setInhalt} neueNotiz={() => void neueNotiz()} ladeHoch={(d) => void ladeHoch(d)} laedtHoch={laedtHoch} />}
    </div>
  );
}
