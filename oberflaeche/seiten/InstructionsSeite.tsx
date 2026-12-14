// Instructions & Skills: links alles aus dem Instructions-Ordner (mit Import und „+“ je Gruppe), rechts die
// gewählte Datei mit Speichern und einem Menü für Exportieren, Umbenennen und Löschen.
// Zwei Modi zum Schreiben: „Editor“ (Kopf als Formular, Abschnitte als Karten, Bausteine) und „Markdown“
// (die Datei als Text). Gespeichert wird immer die .md-Datei – die Dateien bleiben die Wahrheit (E-30).
// Bei Skills daneben der Dateibaum mit scripts/, references/ und assets/. Zugeordnet wird auf der Agenten-Seite.
import { useEffect, useRef, useState } from "react";
import type { InstructionsUebersicht } from "../../gemeinsam/typen.ts";
import * as api from "../api.ts";
import { groessenText } from "../dateien-lesen.ts";
import { DokumentEditor } from "../komponenten/instructions/DokumentEditor.tsx";
import { ImportKnoepfe } from "../komponenten/instructions/ImportKnoepfe.tsx";
import { SkillDateien } from "../komponenten/instructions/SkillDateien.tsx";
import type { DateiArt } from "../komponenten/instructions/vorlagen.ts";
import { MehrMenue } from "../komponenten/MehrMenue.tsx";
import { Zeichen } from "../komponenten/Zeichen.tsx";

type Auswahl = { art: "instruction"; pfad: string } | { art: "skill"; pfad: string; datei: string };
type Modus = "editor" | "markdown";

/** Geladene Datei: text null = keine Textdatei (Bild, Archiv …) */
interface Geladen {
  text: string | null;
  groesse: number;
}

const modusSchluessel = "instructions-modus";
const istBild = (datei: string) => /\.(png|jpe?g|gif|webp|svg)$/i.test(datei);

export function InstructionsSeite() {
  const [uebersicht, setUebersicht] = useState<InstructionsUebersicht | null>(null);
  const [auswahl, setAuswahl] = useState<Auswahl | null>(null);
  const [geladen, setGeladen] = useState<Geladen | null>(null);
  const [entwurf, setEntwurf] = useState("");
  const [modus, setModus] = useState<Modus>(() => (localStorage.getItem(modusSchluessel) === "markdown" ? "markdown" : "editor"));
  const [fehler, setFehler] = useState<string | null>(null);
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  /** Gegen veraltete Antworten, wenn schnell hintereinander gewählt wird */
  const ladeNr = useRef(0);

  const geaendert = geladen?.text != null && entwurf !== geladen.text;
  const skill = auswahl?.art === "skill" ? (uebersicht?.skills.find((s) => s.pfad === auswahl.pfad) ?? null) : null;
  const instruction = auswahl?.art === "instruction" ? (uebersicht?.instructions.find((i) => i.pfad === auswahl.pfad) ?? null) : null;
  const zugeordnet = skill?.agenten ?? instruction?.agenten ?? [];
  const datei = auswahl?.art === "skill" ? auswahl.datei : (auswahl?.pfad ?? "");
  const istMarkdown = /\.md$/i.test(datei);
  const dateiArt: DateiArt = auswahl?.art === "instruction" ? "instruction" : datei === "SKILL.md" ? "skill" : "markdown";

  useEffect(() => {
    api.holeInstructions().then(setUebersicht).catch((e) => setFehler(e.message));
  }, []);

  useEffect(() => {
    localStorage.setItem(modusSchluessel, modus);
  }, [modus]);

  // Datei laden, wenn die Auswahl wechselt. Zeilenenden wie im Browser (\n); beim Speichern stellt der Server sie wieder her.
  const auswahlSchluessel = JSON.stringify(auswahl);
  useEffect(() => {
    setGeladen(null);
    setEntwurf("");
    if (!auswahl) return;
    const nr = ++ladeNr.current;
    const laden =
      auswahl.art === "instruction" || auswahl.datei === "SKILL.md"
        ? api.holeInstructionDatei(auswahl.art === "instruction" ? auswahl.pfad : `${auswahl.pfad}/SKILL.md`).then((d) => ({ text: d.inhalt, groesse: d.inhalt.length }))
        : api.holeSkillDatei(auswahl.pfad, auswahl.datei);
    laden
      .then((d) => {
        if (nr !== ladeNr.current) return;
        const text = d.text === null ? null : d.text.replace(/\r\n/g, "\n");
        setGeladen({ text, groesse: d.groesse });
        setEntwurf(text ?? "");
      })
      .catch((e) => nr === ladeNr.current && setFehler(e.message));
  }, [auswahlSchluessel]);

  // Ungespeichertes nicht still verlieren, wenn der Tab geschlossen wird
  useEffect(() => {
    if (!geaendert) return;
    const warne = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warne);
    return () => window.removeEventListener("beforeunload", warne);
  }, [geaendert]);

  // Strg+S speichert
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (geaendert) speichere();
      }
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  });

  /** Wechselt die Auswahl; fragt bei ungespeicherten Änderungen. false = abgebrochen */
  function waehle(neu: Auswahl | null): boolean {
    if (JSON.stringify(neu) === auswahlSchluessel) return true;
    if (geaendert && !confirm("Ungespeicherte Änderungen verwerfen?")) return false;
    setFehler(null);
    setAuswahl(neu);
    return true;
  }

  async function fuehreAus(arbeit: () => Promise<void>) {
    setBeschaeftigt(true);
    setFehler(null);
    try {
      await arbeit();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  function speichere() {
    if (!auswahl || !geaendert) return;
    const text = entwurf;
    fuehreAus(async () => {
      if (auswahl.art === "instruction") setUebersicht(await api.speichereInstructionDatei(auswahl.pfad, text));
      else if (auswahl.datei === "SKILL.md") setUebersicht(await api.speichereInstructionDatei(`${auswahl.pfad}/SKILL.md`, text));
      else setUebersicht(await api.speichereSkillDatei(auswahl.pfad, auswahl.datei, text));
      setGeladen((bisher) => (bisher ? { ...bisher, text } : bisher));
    });
  }

  function legeAn(art: "instruction" | "skill") {
    if (geaendert && !confirm("Ungespeicherte Änderungen verwerfen?")) return;
    const name = prompt(
      art === "skill"
        ? "Name des Skills (Ordnername, z. B. abap-review):"
        : "Name der Instruction (z. B. abap-klassen – daraus wird abap-klassen.instructions.md):",
    );
    if (!name?.trim()) return;
    fuehreAus(async () => {
      const antwort = await api.legeInstructionAn(art, name.trim());
      setUebersicht(antwort.uebersicht);
      setAuswahl(art === "skill" ? { art, pfad: antwort.pfad.replace(/\/SKILL\.md$/, ""), datei: "SKILL.md" } : { art, pfad: antwort.pfad });
    });
  }

  /** Umbenennen und Löschen: bei Skills der Ordner, bei Instructions die Datei */
  function benenneUm() {
    if (!auswahl || (geaendert && !confirm("Ungespeicherte Änderungen verwerfen?"))) return;
    const alt = auswahl.art === "skill" ? auswahl.pfad.split("/").pop()! : auswahl.pfad.split("/").pop()!.replace(/\.instructions\.md$/, "");
    const name = prompt(`Neuer Name (bisher ${alt}). Zuordnungen bei den Agenten ziehen mit:`, alt);
    if (!name?.trim() || name.trim() === alt) return;
    fuehreAus(async () => {
      const antwort = await api.benenneInstructionUm(auswahl.art, auswahl.pfad, name.trim());
      setUebersicht(antwort.uebersicht);
      setAuswahl(
        auswahl.art === "skill" ? { art: "skill", pfad: antwort.pfad.replace(/\/SKILL\.md$/, ""), datei: auswahl.datei } : { art: "instruction", pfad: antwort.pfad },
      );
    });
  }

  function loesche() {
    if (!auswahl) return;
    const was = skill
      ? `den Skill „${skill.name}“ mit seinem ganzen Ordner ${skill.pfad}${skill.dateien.length > 0 ? ` (samt ${skill.dateien.length} weiteren Dateien)` : ""}`
      : `die Instruction ${auswahl.pfad}`;
    const hinweis = zugeordnet.length > 0 ? `\nZugeordnet bei: ${zugeordnet.join(", ")} – die Zuordnung entfällt.` : "";
    if (!confirm(`Wirklich ${was} löschen? Das lässt sich in der App nicht rückgängig machen.${hinweis}`)) return;
    fuehreAus(async () => {
      setUebersicht(await api.loescheInstruction(auswahl.art, auswahl.pfad));
      setGeladen(null);
      setAuswahl(null);
    });
  }

  const name = skill ? skill.name : (auswahl?.pfad.split("/").pop()?.replace(/\.instructions\.md$/, "") ?? "");

  const editorBereich = auswahl && (
    <div className="datei-bereich">
      {skill && datei !== "SKILL.md" && <div className="datei-pfad">{datei}</div>}

      {!geladen && <p className="leer">Lädt …</p>}

      {geladen && geladen.text === null && auswahl.art === "skill" && (
        <div className="binaer-datei">
          {istBild(datei) && <img className="bild-vorschau" src={api.skillDateiAdresse(auswahl.pfad, datei)} alt={datei} />}
          <a className="knopf klein" href={api.skillDateiAdresse(auswahl.pfad, datei)} download title="Keine Textdatei – nur herunterladen, ersetzen oder löschen">
            <Zeichen name="herunterladen" groesse={13} /> Herunterladen ({groessenText(geladen.groesse)})
          </a>
        </div>
      )}

      {geladen?.text != null &&
        (istMarkdown && modus === "editor" ? (
          <DokumentEditor
            key={auswahlSchluessel}
            text={entwurf}
            aendere={setEntwurf}
            art={dateiArt}
            dateien={skill?.dateien ?? []}
            ordnerName={skill ? skill.pfad.split("/").pop() : undefined}
          />
        ) : (
          <textarea className="editor" value={entwurf} onChange={(e) => setEntwurf(e.target.value)} spellCheck={false} />
        ))}
    </div>
  );

  const keinOrdner = !!uebersicht?.fehler || beschaeftigt;

  return (
    <div className="zweispaltig">
      <aside className="seiten-liste">
        <div className="liste-kopf" title={uebersicht ? `Ordner: ${uebersicht.ordner} (einstellungen.json: instructionsOrdner)` : undefined}>
          <span>Instructions & Skills</span>
          <span className="leiste-luecke" />
          <ImportKnoepfe
            deaktiviert={!!uebersicht?.fehler}
            meldeFehler={setFehler}
            importiert={(neu, was, pfad) => {
              setUebersicht(neu);
              const ziel: Auswahl = was === "skill" ? { art: "skill", pfad, datei: "SKILL.md" } : { art: "instruction", pfad };
              // Gleiche Auswahl (ersetzt): neu laden
              if (JSON.stringify(ziel) === auswahlSchluessel) {
                setAuswahl(null);
                setTimeout(() => setAuswahl(ziel));
              } else waehle(ziel);
            }}
          />
        </div>

        <div className="listen-titel mit-knopf">
          Instructions
          <button className="knopf-symbol" onClick={() => legeAn("instruction")} disabled={keinOrdner} title="Neue Instruction">
            <Zeichen name="plus" groesse={14} />
          </button>
        </div>
        {uebersicht?.instructions.map((i) => (
          <button
            key={i.pfad}
            className={auswahl?.art === "instruction" && auswahl.pfad === i.pfad ? "listen-eintrag aktiv" : "listen-eintrag"}
            onClick={() => waehle({ art: "instruction", pfad: i.pfad })}
            title={i.beschreibung || i.pfad}
          >
            <Zeichen name="datei" groesse={14} />
            <span className="chat-titel">{i.pfad.replace(/\.instructions\.md$/, "")}</span>
          </button>
        ))}

        <div className="listen-titel mit-knopf">
          Skills
          <button className="knopf-symbol" onClick={() => legeAn("skill")} disabled={keinOrdner} title="Neuer Skill">
            <Zeichen name="plus" groesse={14} />
          </button>
        </div>
        {[...(uebersicht?.skills ?? [])].sort((a, b) => a.name.localeCompare(b.name)).map((s) => (
          <button
            key={s.pfad}
            className={auswahl?.art === "skill" && auswahl.pfad === s.pfad ? "listen-eintrag aktiv" : "listen-eintrag"}
            onClick={() => waehle({ art: "skill", pfad: s.pfad, datei: "SKILL.md" })}
            title={s.beschreibung || s.pfad}
          >
            <Zeichen name="denken" groesse={14} />
            <span className="chat-titel">{s.name}</span>
          </button>
        ))}
      </aside>

      <section className="agent-seite">
        {auswahl ? (
          <header className="seiten-kopf">
            <div className="seiten-kopf-titel">
              <h2>{name}</h2>
              <span className="seiten-kopf-zeile" title={auswahl.art === "skill" ? `${auswahl.pfad}/` : auswahl.pfad}>
                {zugeordnet.length > 0 ? `Benutzt von ${zugeordnet.join(", ")}` : "Von keinem Agenten benutzt"}
              </span>
            </div>
            {istMarkdown && geladen?.text != null && (
              <div className="modus-umschalter" role="tablist" aria-label="Ansicht">
                <button type="button" role="tab" aria-selected={modus === "editor"} className={modus === "editor" ? "aktiv" : ""} onClick={() => setModus("editor")}>
                  Editor
                </button>
                <button type="button" role="tab" aria-selected={modus === "markdown"} className={modus === "markdown" ? "aktiv" : ""} onClick={() => setModus("markdown")}>
                  Markdown
                </button>
              </div>
            )}
            {geaendert && (
              <button type="button" className="knopf leise" onClick={() => geladen && setEntwurf(geladen.text ?? "")} disabled={beschaeftigt}>
                Verwerfen
              </button>
            )}
            {geladen?.text != null && (
              <button type="button" className="knopf haupt" onClick={speichere} disabled={!geaendert || beschaeftigt} title="Speichern (Strg+S) – gilt ab der nächsten Nachricht">
                Speichern
              </button>
            )}
            <MehrMenue
              eintraege={[
                {
                  titel: auswahl.art === "skill" ? "Exportieren (ZIP)" : "Exportieren",
                  zeichen: "herunterladen",
                  herunterladen: api.exportAdresse(auswahl.art, auswahl.pfad),
                },
                { titel: "Umbenennen", zeichen: "stift", aktion: benenneUm, deaktiviert: beschaeftigt },
                { titel: "Löschen", zeichen: "papierkorb", aktion: loesche, gefaehrlich: true, deaktiviert: beschaeftigt },
              ]}
            />
          </header>
        ) : null}
        {uebersicht?.fehler && <div className="fehlerleiste">{uebersicht.fehler}</div>}
        {fehler && <div className="fehlerleiste">{fehler}</div>}
        {!auswahl && !uebersicht?.fehler && <div className="leer mitte">Nichts gewählt.</div>}

        {/* Beim Skill stehen die Dateien als Balken rechts – wie die Leiste der Agenten-Seite */}
        {auswahl && (
          <div className="skill-koerper">
            <div className="instructions-inhalt">{editorBereich}</div>
            {skill && (
              <SkillDateien
                skill={skill}
                gewaehlt={auswahl.art === "skill" ? auswahl.datei : "SKILL.md"}
                waehle={(d) => waehle({ art: "skill", pfad: skill.pfad, datei: d })}
                neueUebersicht={setUebersicht}
                meldeFehler={setFehler}
              />
            )}
          </div>
        )}
      </section>
    </div>
  );
}
