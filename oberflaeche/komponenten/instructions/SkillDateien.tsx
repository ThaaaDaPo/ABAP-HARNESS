// Die Dateien eines Skills als Baum, als Balken rechts neben dem Editor: oben die SKILL.md, darunter immer scripts/, references/ und assets/
// (auch wenn sie noch leer sind – so ist klar, was es gibt; wofür, steht im Tooltip), dann alles Weitere. Oben:
// neue Datei, neuer Ordner, hochladen; je Ordner dasselbe; je Datei: umbenennen/verschieben, herunterladen, löschen.
import { useRef, useState } from "react";
import { istSkript, standardOrdner } from "../../../gemeinsam/skills.ts";
import type { InstructionsUebersicht, SkillInfo } from "../../../gemeinsam/typen.ts";
import * as api from "../../api.ts";
import { alsBase64, maxDateiBytes } from "../../dateien-lesen.ts";
import { Zeichen } from "../Zeichen.tsx";
import { neueDateiInhalt } from "./vorlagen.ts";

const ordnerHinweise: Record<string, string> = {
  scripts: "Skripte (.js, .mjs, .ps1) – der Agent startet sie mit skript_ausfuehren.",
  references: "Nachschlagewerke, die der Agent bei Bedarf liest.",
  assets: "Vorlagen, Bilder und Daten für Ergebnisse.",
};

const beispielNamen: Record<string, string> = {
  scripts: "pruefe.mjs",
  references: "regeln.md",
  assets: "vorlage.md",
};

interface Eigenschaften {
  skill: SkillInfo;
  /** Gewählte Datei (Pfad im Skill), "SKILL.md" für die Hauptdatei */
  gewaehlt: string;
  /** Liefert false, wenn der Wechsel abgebrochen wurde (ungespeicherte Änderungen) */
  waehle: (datei: string) => boolean;
  neueUebersicht: (uebersicht: InstructionsUebersicht) => void;
  meldeFehler: (text: string | null) => void;
}

export function SkillDateien({ skill, gewaehlt, waehle, neueUebersicht, meldeFehler }: Eigenschaften) {
  const auswahl = useRef<HTMLInputElement>(null);
  const [zielOrdner, setZielOrdner] = useState("");
  const [beschaeftigt, setBeschaeftigt] = useState(false);

  async function fuehreAus(arbeit: () => Promise<void>) {
    setBeschaeftigt(true);
    meldeFehler(null);
    try {
      await arbeit();
    } catch (e) {
      meldeFehler((e as Error).message);
    } finally {
      setBeschaeftigt(false);
    }
  }

  function neueDatei(ordner: string) {
    const name = prompt(
      ordner ? `Neue Datei in ${ordner}/ (z. B. ${beispielNamen[ordner] ?? "notiz.md"}):` : "Neue Datei (Pfad im Skill, z. B. beispiele/eingabe.txt):",
    );
    if (!name?.trim()) return;
    const datei = ordner ? `${ordner}/${name.trim()}` : name.trim();
    fuehreAus(async () => {
      neueUebersicht(await api.speichereSkillDatei(skill.pfad, datei, neueDateiInhalt(datei), true));
      waehle(datei);
    });
  }

  function neuerOrdner() {
    const name = prompt("Neuer Ordner im Skill (z. B. beispiele):");
    if (!name?.trim()) return;
    fuehreAus(async () => neueUebersicht(await api.legeSkillOrdnerAn(skill.pfad, name.trim())));
  }

  function hochladen(ordner: string) {
    setZielOrdner(ordner);
    auswahl.current?.click();
  }

  async function gewaehltHochladen(dateien: File[]) {
    const zuGross = dateien.find((d) => d.size > maxDateiBytes);
    if (zuGross) return meldeFehler(`${zuGross.name} ist größer als 25 MB.`);
    await fuehreAus(async () => {
      const inhalte = await Promise.all(dateien.map(alsBase64));
      try {
        neueUebersicht(await api.ladeSkillDateienHoch(skill.pfad, zielOrdner, inhalte));
      } catch (e) {
        if (!/gibt es schon/.test((e as Error).message) || !confirm(`${(e as Error).message} Ersetzen?`)) throw e;
        neueUebersicht(await api.ladeSkillDateienHoch(skill.pfad, zielOrdner, inhalte, true));
      }
    });
  }

  function umbenennen(datei: string) {
    const neu = prompt("Neuer Name bzw. Pfad im Skill (auch in einen anderen Ordner, z. B. references/alt.md):", datei.replace(/\/$/, ""));
    if (!neu?.trim() || neu.trim() === datei.replace(/\/$/, "")) return;
    fuehreAus(async () => {
      const antwort = await api.benenneSkillDateiUm(skill.pfad, datei.replace(/\/$/, ""), neu.trim());
      neueUebersicht(antwort.uebersicht);
      if (gewaehlt === datei) waehle(antwort.datei);
    });
  }

  function loeschen(datei: string) {
    const ordner = datei.endsWith("/");
    if (!confirm(`${ordner ? "Ordner" : "Datei"} ${datei} ${ordner ? "samt Inhalt " : ""}löschen? Das lässt sich in der App nicht rückgängig machen.`)) return;
    fuehreAus(async () => {
      neueUebersicht(await api.loescheSkillDatei(skill.pfad, datei.replace(/\/$/, "")));
      if (gewaehlt === datei || gewaehlt.startsWith(datei)) waehle("SKILL.md");
    });
  }

  function zeile(datei: string, anzeige: string) {
    const istOrdner = datei.endsWith("/");
    return (
      <div key={datei} className={`datei-zeile${gewaehlt === datei ? " aktiv" : ""}`}>
        <button type="button" className="datei-name" onClick={() => !istOrdner && waehle(datei)} disabled={istOrdner} title={datei}>
          <Zeichen name={istOrdner ? "ordner" : "datei"} groesse={13} />
          <span>{anzeige}</span>
          {istSkript(datei) && <span className="marke-skript">Skript</span>}
        </button>
        <span className="datei-aktionen">
          {!istOrdner && (
            <a className="knopf-symbol" href={api.skillDateiAdresse(skill.pfad, datei)} download title="Herunterladen">
              <Zeichen name="herunterladen" groesse={13} />
            </a>
          )}
          <button type="button" className="knopf-symbol" onClick={() => umbenennen(datei)} title="Umbenennen oder verschieben" disabled={beschaeftigt}>
            <Zeichen name="stift" groesse={13} />
          </button>
          <button type="button" className="knopf-symbol" onClick={() => loeschen(datei)} title="Löschen" disabled={beschaeftigt}>
            <Zeichen name="papierkorb" groesse={13} />
          </button>
        </span>
      </div>
    );
  }

  const weitere = skill.dateien.filter((d) => !standardOrdner.some((o) => d.startsWith(`${o}/`)));

  return (
    <aside className="skill-dateien" aria-label="Dateien im Skill">
      <input
        ref={auswahl}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const dateien = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (dateien.length > 0) gewaehltHochladen(dateien);
        }}
      />

      <div className="dateien-kopf">
        <span>Dateien</span>
        <span className="leiste-luecke" />
        <button type="button" className="knopf-symbol" onClick={() => neueDatei("")} title="Neue Datei" disabled={beschaeftigt}>
          <Zeichen name="plus" groesse={13} />
        </button>
        <button type="button" className="knopf-symbol" onClick={neuerOrdner} title="Neuer Ordner" disabled={beschaeftigt}>
          <Zeichen name="ordner" groesse={13} />
        </button>
        <button type="button" className="knopf-symbol" onClick={() => hochladen("")} title="Hochladen" disabled={beschaeftigt}>
          <Zeichen name="hochladen" groesse={13} />
        </button>
      </div>

      <div className={`datei-zeile haupt${gewaehlt === "SKILL.md" ? " aktiv" : ""}`}>
        <button type="button" className="datei-name" onClick={() => waehle("SKILL.md")}>
          <Zeichen name="buch" groesse={13} />
          <span>SKILL.md</span>
        </button>
      </div>

      {standardOrdner.map((ordner) => {
        const inhalt = skill.dateien.filter((d) => d.startsWith(`${ordner}/`) && d !== `${ordner}/`);
        return (
          <div key={ordner} className="datei-ordner">
            <div className="ordner-kopf" title={ordnerHinweise[ordner]}>
              <Zeichen name="ordner" groesse={13} />
              <span>{ordner}/</span>
              <span className="leiste-luecke" />
              <button type="button" className="knopf-symbol" onClick={() => neueDatei(ordner)} title={`Neue Datei in ${ordner}/`} disabled={beschaeftigt}>
                <Zeichen name="plus" groesse={13} />
              </button>
              <button type="button" className="knopf-symbol" onClick={() => hochladen(ordner)} title={`In ${ordner}/ hochladen`} disabled={beschaeftigt}>
                <Zeichen name="hochladen" groesse={13} />
              </button>
            </div>
            {inhalt.map((d) => zeile(d, d.slice(ordner.length + 1)))}
          </div>
        );
      })}

      {weitere.length > 0 && (
        <div className="datei-ordner">
          <div className="ordner-kopf">
            <span>Weitere</span>
          </div>
          {weitere.map((d) => zeile(d, d))}
        </div>
      )}

    </aside>
  );
}
