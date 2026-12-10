// Eingabe unten im Chat, wie bei ChatGPT/Claude: ein Feld, das mitwächst, darunter eine Leiste mit
// Anhängen, Modell, Thinking Effort, Context Window (E-111), Mikrofon (E-112) und Senden.
// Enter schickt ab, Umschalt+Enter macht eine neue Zeile. Solange der Agent arbeitet oder der Chat
// eingereiht ist, wird aus Senden „Anhalten“.
// Dateien hängt man über die Büroklammer an, zieht sie auf das Feld oder fügt sie ein (z. B. einen
// Screenshot). Fast jede Art geht – nur PDFs nicht (E-103).
// Chats laufen parallel: Was David angefangen hat zu schreiben (samt Anhängen), bleibt je Chat stehen,
// wenn er in einen anderen wechselt – bis die Seite neu geladen wird.
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import type { AufgabenStatus } from "../../gemeinsam/typen.ts";
import { groessenText, istPdf, maxDateiBytes, pdfMeldung } from "../dateien-lesen.ts";
import { Zeichen } from "./Zeichen.tsx";

interface Eigenschaften {
  /** Für den Entwurf je Chat */
  chatId: string;
  status: AufgabenStatus;
  /** Platzhalter, wenn der Chat auf eine Freigabe oder Antwort wartet */
  hinweis?: string;
  sende: (text: string, dateien: File[]) => Promise<boolean>;
  brecheAb: () => void;
  /** Modell, Thinking Effort, Context Window */
  leiste: ReactNode;
  /** Sprechen im Chat ein- bzw. ausschalten */
  sprechen: { aktiv: boolean; umschalten: () => void };
}

const platzhalter: Partial<Record<AufgabenStatus, string>> = {
  arbeitet: "Der Agent arbeitet … (du kannst schon weiterschreiben)",
  eingereiht: "Eingereiht – kommt gleich dran",
};

/** Angefangene Nachrichten je Chat */
const entwuerfe = new Map<string, { text: string; dateien: File[] }>();

const maxDateien = 10;
/** So hoch wächst das Feld höchstens, danach scrollt es */
const maxHoehe = 240;

export function Eingabefeld({ chatId, status, hinweis, sende, brecheAb, leiste, sprechen }: Eigenschaften) {
  // Die Chat-Seite baut das Feld je Chat neu auf (key) – dann gilt der Entwurf dieses Chats
  const [text, setText] = useState(() => entwuerfe.get(chatId)?.text ?? "");
  const [dateien, setDateien] = useState<File[]>(() => entwuerfe.get(chatId)?.dateien ?? []);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [sendet, setSendet] = useState(false);
  const [ziehen, setZiehen] = useState(false);
  const auswahl = useRef<HTMLInputElement>(null);
  const feld = useRef<HTMLTextAreaElement>(null);
  const beschaeftigt = status === "arbeitet" || status === "eingereiht";
  // Wartet der Agent auf eine Antwort, geht das Eingabefeld auch während des Laufs
  const darfSenden = !beschaeftigt || !!hinweis;
  const leer = !text.trim() && dateien.length === 0;

  useEffect(() => {
    if (text || dateien.length > 0) entwuerfe.set(chatId, { text, dateien });
    else entwuerfe.delete(chatId);
  }, [chatId, text, dateien]);

  // Feld wächst mit dem Text
  useEffect(() => {
    const f = feld.current;
    if (!f) return;
    f.style.height = "auto";
    f.style.height = `${Math.min(f.scrollHeight, maxHoehe)}px`;
  }, [text]);

  function fuegeHinzu(neu: File[]) {
    const pdfs = neu.filter(istPdf);
    const zuGross = neu.filter((d) => !istPdf(d) && d.size > maxDateiBytes);
    const passend = neu.filter((d) => !istPdf(d) && d.size <= maxDateiBytes);
    const alle = [...dateien, ...passend].slice(0, maxDateien);
    setDateien(alle);
    if (pdfs.length > 0) setMeldung(`${pdfs.map((d) => d.name).join(", ")}: ${pdfMeldung}`);
    else if (zuGross.length > 0) setMeldung(`Zu groß (höchstens 25 MB): ${zuGross.map((d) => d.name).join(", ")}`);
    else if (dateien.length + passend.length > maxDateien) setMeldung(`Höchstens ${maxDateien} Dateien je Nachricht.`);
    else setMeldung(null);
  }

  async function abschicken() {
    if (leer || !darfSenden || sendet) return;
    setSendet(true);
    // Text und Dateien erst leeren, wenn der Server sie angenommen hat – sonst wären sie bei einem Fehler weg
    if (await sende(text.trim(), dateien)) {
      setText("");
      setDateien([]);
      setMeldung(null);
    }
    setSendet(false);
  }

  function beiTaste(taste: KeyboardEvent<HTMLTextAreaElement>) {
    if (taste.key === "Enter" && !taste.shiftKey && !taste.nativeEvent.isComposing) {
      taste.preventDefault();
      void abschicken();
    }
  }

  function beiEinfuegen(e: ClipboardEvent<HTMLTextAreaElement>) {
    const eingefuegt = [...e.clipboardData.files];
    if (eingefuegt.length === 0) return;
    e.preventDefault();
    // Screenshots heißen in der Zwischenablage meist nur „image.png“
    fuegeHinzu(eingefuegt.map((d) => (d.name === "image.png" ? new File([d], `Bild-${new Date().toLocaleTimeString("de-DE").replace(/:/g, "-")}.png`, { type: d.type }) : d)));
  }

  function beiAblegen(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setZiehen(false);
    fuegeHinzu([...e.dataTransfer.files]);
  }

  const anhalten = beschaeftigt && leer;

  return (
    <div
      className={`eingabe-box${ziehen ? " ziehen" : ""}`}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        setZiehen(true);
      }}
      onDragLeave={() => setZiehen(false)}
      onDrop={beiAblegen}
      onClick={(e) => {
        // Klick in die freie Fläche setzt den Cursor ins Feld
        if (e.target === e.currentTarget) feld.current?.focus();
      }}
    >
      {(dateien.length > 0 || meldung) && (
        <div className="anhaenge">
          {dateien.map((d, i) => (
            <span key={`${d.name}-${i}`} className="anhang-marke">
              <Zeichen name="bueroklammer" groesse={12} />
              {d.name} <span className="leise-text">{groessenText(d.size)}</span>
              <button className="anhang-weg" onClick={() => setDateien(dateien.filter((_, j) => j !== i))} title="Entfernen" aria-label={`${d.name} entfernen`}>
                <Zeichen name="kreuz" groesse={11} />
              </button>
            </span>
          ))}
          {meldung && <span className="fehler-text">{meldung}</span>}
        </div>
      )}

      <textarea
        ref={feld}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={beiTaste}
        onPaste={beiEinfuegen}
        placeholder={hinweis ?? platzhalter[status] ?? "Nachricht an den Agenten …"}
        rows={1}
      />

      <div className="eingabe-leiste">
        <button className="rund-knopf" onClick={() => auswahl.current?.click()} disabled={sendet} title="Dateien anhängen (oder hierher ziehen bzw. einfügen)" aria-label="Dateien anhängen">
          <Zeichen name="bueroklammer" groesse={17} />
        </button>
        <input
          ref={auswahl}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            fuegeHinzu([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        {leiste}
        <span className="leiste-luecke" />
        <button
          className={`rund-knopf${sprechen.aktiv ? " an" : ""}`}
          onClick={sprechen.umschalten}
          title={sprechen.aktiv ? "Sprechen beenden" : "Mit dem Sprachassistenten sprechen"}
          aria-label={sprechen.aktiv ? "Sprechen beenden" : "Sprechen"}
          aria-pressed={sprechen.aktiv}
        >
          <Zeichen name={sprechen.aktiv ? "mikrofonAus" : "mikrofon"} groesse={17} />
        </button>
        {anhalten ? (
          <button className="senden-knopf anhalten" onClick={brecheAb} title={status === "eingereiht" ? "Aus der Warteschlange nehmen" : "Agent anhalten"} aria-label="Anhalten">
            <Zeichen name="stopp" groesse={14} />
          </button>
        ) : (
          <button className="senden-knopf" onClick={() => void abschicken()} disabled={leer || sendet || !darfSenden} title={sendet && dateien.length > 0 ? "Lädt hoch …" : "Senden (Enter)"} aria-label="Senden">
            {sendet ? <span className="kreisel" /> : <Zeichen name="senden" groesse={17} />}
          </button>
        )}
      </div>
    </div>
  );
}
