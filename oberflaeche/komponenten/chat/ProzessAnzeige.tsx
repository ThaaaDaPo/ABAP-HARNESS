// Der Prozess einer Runde (E-107): was der Agent auf dem Weg zum Ergebnis tut. Standardmäßig steht nur
// eine dezente Zeile da – während er arbeitet die aktuelle Aktion (denkt, ruft ein Tool auf, wartet auf
// deine Freigabe), danach eine Zusammenfassung. Aufgeklappt zeigt sie alles der Reihe nach. Bewusst
// leiser als die Antwort darunter: Das hier ist der Weg, nicht das Ergebnis.
import { useEffect, useMemo, useState } from "react";
import { stelleDar } from "../../../gemeinsam/argumente-darstellung.ts";
import type { AufgabenStatus, PostfachEintrag } from "../../../gemeinsam/typen.ts";
import { AuftragsBaum } from "../ablauf/AuftragsBaum.tsx";
import { ArgumenteAnzeige, ergebnisLesbar } from "../ArgumenteAnzeige.tsx";
import { Markdown } from "../Markdown.tsx";
import { WorkflowLaufKarte } from "../WorkflowLaufKarte.tsx";
import { Zeichen, type ZeichenName } from "../Zeichen.tsx";
import { dauer, prozessZusammenfassung, type ProzessSchritt, type Runde, type ToolAufrufDaten } from "./runden.ts";

/** Was gerade live passiert (nur in der laufenden Runde) */
export interface LiveStand {
  status: AufgabenStatus;
  /** Denken des Modells, solange es denkt */
  denkText: string;
  /** Antwort, die gerade geschrieben wird */
  schreibText: string;
  /** Kurzer Satz von Copilot, was der Agent vorhat */
  absicht: string;
}

interface Eigenschaften {
  runde: Runde;
  /** Gesetzt, solange die Runde läuft */
  live: LiveStand | null;
  eintraege: PostfachEintrag[];
  aufgabeId: string;
  /** Der Chat arbeitet oder wartet noch (für die Aufträge) */
  chatAktiv: boolean;
  zeigeLauf?: (nr: number) => void;
  zeigeChat?: (aufgabeId: string) => void;
}

interface Aktion {
  zeichen: ZeichenName;
  text: string;
  zusatz?: string;
  /** Wartet auf David – hervorheben */
  wartet?: boolean;
}

const toolName = (aufruf: ToolAufrufDaten) => aufruf.toolName || "Tool";

/** Die eine Zeile, solange der Agent arbeitet: das Neueste, was gerade passiert */
function aktuelleAktion(runde: Runde, live: LiveStand, eintraege: PostfachEintrag[]): Aktion {
  const offen = (nr: number) => eintraege.some((e) => e.nr === nr && (e.status === "offen" || e.status === "fehlgeschlagen"));
  for (const s of [...runde.schritte].reverse()) {
    if (s.art === "postfach" && offen(s.nr)) {
      if (s.eintragsArt === "rueckfrage") return { zeichen: "frage", text: "Wartet auf deine Antwort", wartet: true };
      const eintrag = eintraege.find((e) => e.nr === s.nr);
      return { zeichen: "schild", text: "Wartet auf deine Freigabe", zusatz: eintrag ? `${eintrag.server}-${eintrag.tool}` : undefined, wartet: true };
    }
  }
  if (live.status === "eingereiht") return { zeichen: "pause", text: "Eingereiht – kommt gleich dran" };
  const letzter = runde.schritte.at(-1);
  if (letzter?.art === "tool" && !letzter.aufruf.ende) {
    return { zeichen: "werkzeug", text: toolName(letzter.aufruf), zusatz: stelleDar(letzter.aufruf.argumente).kurzfassung ?? undefined };
  }
  if (letzter?.art === "auftraege" && letzter.liste.some((a) => !a.ende)) {
    const laufend = letzter.liste.filter((a) => !a.ende);
    return { zeichen: "agentenNetz", text: `Beauftragte Agenten arbeiten`, zusatz: laufend.map((a) => a.agentName).join(", ") };
  }
  if (letzter?.art === "workflow") return { zeichen: "workflow", text: `Workflow „${letzter.workflowName}“`, zusatz: `Lauf #${letzter.laufNr}` };
  if (live.denkText) {
    const zeilen = live.denkText.trim().split(/\n+/);
    return { zeichen: "denken", text: "Denkt nach", zusatz: zeilen.at(-1)?.slice(-140) };
  }
  if (live.schreibText) return { zeichen: "stift", text: "Schreibt die Antwort" };
  if (live.absicht) return { zeichen: "denken", text: live.absicht };
  return { zeichen: "denken", text: "Arbeitet" };
}

function toolZustand(aufruf: ToolAufrufDaten): { zeichen: ZeichenName | null; klasse: string; text: string } {
  if (!aufruf.ende) return { zeichen: null, klasse: "laeuft", text: "läuft" };
  if (!aufruf.ende.erfolgreich && aufruf.ende.ergebnis.startsWith("Nicht ausgeführt")) return { zeichen: "pause", klasse: "angehalten", text: "nicht ausgeführt" };
  return aufruf.ende.erfolgreich ? { zeichen: "haken", klasse: "ok", text: "erledigt" } : { zeichen: "kreuz", klasse: "fehler", text: "fehlgeschlagen" };
}

/** Ein Tool-Aufruf im Verlauf: Name und worum es geht; aufgeklappt Argumente und Ergebnis */
function ToolSchritt({ aufruf }: { aufruf: ToolAufrufDaten }) {
  const [offen, setOffen] = useState(false);
  const { kurzfassung } = useMemo(() => stelleDar(aufruf.argumente), [aufruf.argumente]);
  const zustand = toolZustand(aufruf);
  return (
    <div className={`schritt schritt-tool ${zustand.klasse}`}>
      <button className="schritt-kopf" onClick={() => setOffen(!offen)} aria-expanded={offen}>
        <span className="schritt-zeichen">{zustand.zeichen ? <Zeichen name="werkzeug" groesse={13} /> : <span className="kreisel" />}</span>
        <span className="schritt-titel code">{toolName(aufruf)}</span>
        {kurzfassung && <span className="schritt-zusatz">{kurzfassung}</span>}
        <span className={`schritt-status ${zustand.klasse}`} title={zustand.text}>
          {zustand.zeichen && <Zeichen name={zustand.zeichen} groesse={12} />}
        </span>
        <span className={`aufklapper${offen ? " offen" : ""}`}><Zeichen name="pfeil" groesse={12} /></span>
      </button>
      {offen && (
        <div className="schritt-details">
          <div className="details-titel">Gesendet</div>
          <ArgumenteAnzeige argumente={aufruf.argumente} ohneKurzfassung />
          {aufruf.ende && (
            <>
              <div className="details-titel">Ergebnis</div>
              <pre>{ergebnisLesbar(aufruf.ende.ergebnis) || "(leer)"}</pre>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Ein Gedankengang: zugeklappt die ersten Zeilen, aufgeklappt ganz */
function GedankenSchritt({ text, live = false }: { text: string; live?: boolean }) {
  const [ganz, setGanz] = useState(false);
  return (
    <div className={`schritt schritt-gedanke${live ? " live" : ""}`}>
      <button className="schritt-kopf" onClick={() => setGanz(!ganz)} aria-expanded={ganz}>
        <span className="schritt-zeichen"><Zeichen name="denken" groesse={13} /></span>
        <span className="schritt-titel">{live ? "Denkt nach …" : "Gedanke"}</span>
        <span className={`aufklapper${ganz ? " offen" : ""}`}><Zeichen name="pfeil" groesse={12} /></span>
      </button>
      <div className={`gedanke-text${ganz || live ? " ganz" : ""}`}>{text.trim()}</div>
    </div>
  );
}

const postfachStatus: Record<string, string> = {
  offen: "wartet auf dich",
  fehlgeschlagen: "Ausführung fehlgeschlagen",
  freigegeben: "freigegeben",
  verworfen: "abgelehnt",
  aenderung_angefordert: "Änderung gewünscht",
  beantwortet: "beantwortet",
  zur_kenntnis: "zur Kenntnis",
};

/** Freigabe oder Rückfrage, über die schon entschieden ist (offene stehen groß unter dem Prozess) */
function PostfachSchritt({ schritt, eintrag }: { schritt: Extract<ProzessSchritt, { art: "postfach" }>; eintrag: PostfachEintrag | undefined }) {
  const [offen, setOffen] = useState(false);
  if (!eintrag) return null;
  const frage = schritt.eintragsArt === "rueckfrage";
  const ende = schritt.ausfuehrung?.ende;
  const fehlgeschlagen = eintrag.status === "fehlgeschlagen" || (eintrag.status === "freigegeben" && ende?.erfolgreich === false);
  const status = fehlgeschlagen ? "fehlgeschlagen" : eintrag.status;
  const titel = frage ? "Rückfrage" : `Freigabe ${eintrag.server}-${eintrag.tool}`;
  const kurz = frage ? String((eintrag.argumente as { frage?: string })?.frage ?? "") : stelleDar(eintrag.argumente).kurzfassung;
  return (
    <div className={`schritt schritt-postfach ${status}`}>
      <button className="schritt-kopf" onClick={() => setOffen(!offen)} aria-expanded={offen}>
        <span className="schritt-zeichen"><Zeichen name={frage ? "frage" : "schild"} groesse={13} /></span>
        <span className={`schritt-titel${frage ? "" : " code"}`}>{titel}</span>
        {kurz && <span className="schritt-zusatz">{kurz}</span>}
        <span className={`schritt-marke ${status}`}>{postfachStatus[status] ?? status}</span>
        <span className={`aufklapper${offen ? " offen" : ""}`}><Zeichen name="pfeil" groesse={12} /></span>
      </button>
      {offen && (
        <div className="schritt-details">
          {frage ? (
            <p className="vorbehalt">{String((eintrag.argumente as { frage?: string })?.frage ?? "")}</p>
          ) : (
            <>
              <div className="details-titel">Gesendet</div>
              <ArgumenteAnzeige argumente={eintrag.argumente} ohneKurzfassung />
            </>
          )}
          {eintrag.antwort && (
            <>
              <div className="details-titel">{frage ? "Deine Antwort" : "Dein Änderungswunsch"}</div>
              <p className="vorbehalt">{eintrag.antwort}</p>
            </>
          )}
          {(eintrag.ergebnis ?? ende?.ergebnis) && eintrag.status === "freigegeben" && (
            <>
              <div className="details-titel">{fehlgeschlagen ? "Fehler" : "Ergebnis"}</div>
              <pre>{ergebnisLesbar(eintrag.ergebnis ?? ende?.ergebnis ?? "")}</pre>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Schritt({ schritt, eintraege, aufgabeId, chatAktiv, zeigeLauf, zeigeChat }: { schritt: ProzessSchritt } & Omit<Eigenschaften, "runde" | "live">) {
  switch (schritt.art) {
    case "gedanke":
      return <GedankenSchritt text={schritt.text} />;
    case "tool":
      return <ToolSchritt aufruf={schritt.aufruf} />;
    case "postfach":
      return <PostfachSchritt schritt={schritt} eintrag={eintraege.find((e) => e.nr === schritt.nr)} />;
    case "zwischentext":
      return (
        <div className="schritt schritt-text">
          <span className="schritt-zeichen"><Zeichen name="chat" groesse={13} /></span>
          <div className="zwischentext"><Markdown text={schritt.text} /></div>
        </div>
      );
    case "hinweis":
      return (
        <div className={`schritt schritt-hinweis ${schritt.ton}`}>
          <span className="schritt-zeichen"><Zeichen name={schritt.ton === "ok" ? "haken" : "info"} groesse={13} /></span>
          <div>
            {schritt.text}
            {schritt.details && <pre>{schritt.details}</pre>}
          </div>
        </div>
      );
    case "auftraege":
      return (
        <div className="schritt schritt-block">
          <AuftragsBaum key={schritt.liste[0].auftragId} chatId={aufgabeId} auftraege={schritt.liste} chatAktiv={chatAktiv} zeigeChat={zeigeChat} />
        </div>
      );
    case "workflow":
      return (
        <div className="schritt schritt-block">
          <WorkflowLaufKarte laufNr={schritt.laufNr} workflowName={schritt.workflowName} zeigeLauf={zeigeLauf} />
        </div>
      );
  }
}

export function ProzessAnzeige({ runde, live, eintraege, aufgabeId, chatAktiv, zeigeLauf, zeigeChat }: Eigenschaften) {
  // Aufträge und Workflows sind live und eher groß – sie klappen von selbst auf, solange sie laufen
  const [offen, setOffen] = useState(false);
  const laeuft = live !== null;

  // Zählt die Sekunden sichtbar mit, solange die Runde läuft
  const [, setTakt] = useState(0);
  useEffect(() => {
    if (!laeuft) return;
    const uhr = setInterval(() => setTakt((t) => t + 1), 1000);
    return () => clearInterval(uhr);
  }, [laeuft]);

  const hatInhalt = runde.schritte.length > 0 || (live && live.denkText);
  if (!laeuft && !hatInhalt) return null;

  const aktion = live ? aktuelleAktion(runde, live, eintraege) : null;
  const zeit = dauer(runde.beginn, laeuft ? new Date().toISOString() : runde.ende);
  const zusammenfassung = prozessZusammenfassung(runde.schritte);

  return (
    <div className={`prozess${laeuft ? " laeuft" : ""}${offen ? " offen" : ""}`}>
      <button className={`prozess-zeile${aktion?.wartet ? " wartet" : ""}`} onClick={() => setOffen(!offen)} aria-expanded={offen} title={offen ? "Verlauf zuklappen" : "Verlauf aufklappen"}>
        {aktion ? (
          <>
            <span className="prozess-zeichen">{aktion.wartet ? <Zeichen name={aktion.zeichen} groesse={14} /> : <span className="kreisel" />}</span>
            <span className={`prozess-text${aktion.wartet ? "" : " schimmern"}`}>{aktion.text}</span>
            {aktion.zusatz && <span className="prozess-zusatz">{aktion.zusatz}</span>}
          </>
        ) : (
          <>
            <span className="prozess-zeichen"><Zeichen name="denken" groesse={14} /></span>
            <span className="prozess-text">{zusammenfassung || "Verlauf"}</span>
          </>
        )}
        {zeit && <span className="prozess-zeit">{zeit}</span>}
        {hatInhalt && <span className={`aufklapper${offen ? " offen" : ""}`}><Zeichen name="pfeil" groesse={12} /></span>}
      </button>

      {offen && (
        <div className="prozess-verlauf">
          {runde.schritte.map((schritt, i) => (
            <Schritt key={i} schritt={schritt} eintraege={eintraege} aufgabeId={aufgabeId} chatAktiv={chatAktiv} zeigeLauf={zeigeLauf} zeigeChat={zeigeChat} />
          ))}
          {live?.denkText && <GedankenSchritt text={live.denkText} live />}
        </div>
      )}
    </div>
  );
}
