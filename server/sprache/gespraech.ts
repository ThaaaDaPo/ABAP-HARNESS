// Ein Gespräch mit dem Voice Agent. Ablauf einer Runde:
//   Mikrofon → Sprechpausen-Erkennung → Äußerung fertig → Erkennung → Text an den Agenten →
//   gestreamte Antwort in Sätze zerlegen → jeden Satz sofort sprechen → Audio an den Browser.
// Spricht David dazwischen oder sagt etwas Neues, wird die laufende Runde abgebrochen: Die neue
// Äußerung gilt. Jede Runde hat eine Nummer; was zu einer alten Runde gehört, wird verworfen.
//
// Nichts Gesagtes geht verloren: Macht David eine Pause und spricht weiter, bevor eine Antwort begonnen
// hat, endet die erste Runde ohne Antwort. Ihr Text bleibt „unbeantwortet“ und geht mit der nächsten
// Äußerung zusammen an das Modell (im Panel als „mitgeschickt“ sichtbar). War die Unterbrechung nur ein
// Geräusch, holt die App die Antwort darauf nach. Als beantwortet gilt ein Text, sobald das Modell zu
// schreiben oder ein Werkzeug aufzurufen begonnen hat – sonst würde z. B. ein Auftrag doppelt erteilt.
//
// Im Chat (E-112) meldet die App außerdem, was der Agent des Chats getan hat oder braucht („Meldung der
// App“). Solche Meldungen warten, bis gerade keine Runde läuft und David nicht spricht – dann sagt der
// Sprachassistent sie in einer eigenen Runde an. Alles, was dabei an das Modell geht, und jeder
// Werkzeug-Aufruf wird auch an die Oberfläche gemeldet – nichts passiert unsichtbar.
import type { Ereignis, GespraechsZustand, SprachEreignis } from "../../gemeinsam/typen.ts";
import type { AgentenSitzung } from "../laufzeit/laufzeit.ts";
import type { Erkenner, Sprachende, Sprecher } from "./bausteine.ts";
import { fuerSprache, SatzSammler } from "./saetze.ts";
import { alsWav } from "./wav.ts";

export interface GespraechsUmgebung {
  erkenner: Erkenner;
  sprecher: Sprecher;
  sprachende: Sprachende;
  /** Liefert die Sitzung beim Agenten – neu aufgebaut, wenn sich Modell oder Auftrag geändert haben */
  sitzung: (empfaenger: (ereignis: Ereignis) => void) => Promise<AgentenSitzung>;
  melde: (ereignis: SprachEreignis) => void;
  /** Verbrauch eines Modellaufrufs, mit der Runde, zu der er gehört */
  verbrauch: (ereignis: Extract<Ereignis, { art: "verbrauch" }>, runde: number) => void;
  /** Stand des Chats für die erste Äußerung – damit der Sprachassistent weiß, worum es gerade geht */
  kontext?: () => string;
}

/** `nachholen`: keine neue Äußerung – die unbeantworteten beantworten (nach einer Unterbrechung durch ein Geräusch) */
type Eingabe = { audio: Float32Array } | { text: string } | { nachholen: true } | { meldung: string; anzeige: string };

/** Wie lange beim Unterbrechen höchstens auf das Ende der alten Runde gewartet wird */
const abbruchWartezeitMs = 3000;

export class Gespraech {
  readonly id: string;
  /** Sprechtempo der Stimme: 1 = normal, größer = schneller */
  tempo = 1;
  private umgebung: GespraechsUmgebung;
  private runde = 0;
  private laufendeRunde: Promise<void> | null = null;
  private sitzungAktiv: AgentenSitzung | null = null;
  private hoerteSprache = false;
  /** Zur laufenden Runde: Sätze sammeln, Sprechen der Reihe nach, Messwerte */
  private satzSammler = new SatzSammler();
  private sprechKette: Promise<void> = Promise.resolve();
  private satzNr = 0;
  private aeusserungEnde = 0;
  private ersterText: number | null = null;
  private ersterTon: number | null = null;
  /** Meldungen der App, die noch angesagt werden müssen */
  private meldungen: { meldung: string; anzeige: string }[] = [];
  /** Den Stand des Chats bekommt der Sprachassistent einmal, mit der ersten Äußerung */
  private kontextGegeben = false;
  /** Erkannte Äußerungen, auf die noch keine Antwort begonnen hat – in der Reihenfolge des Sprechens */
  private unbeantwortet: { text: string }[] = [];
  /** Runden, die gerade auf das Ende der vorigen warten – solange startet nichts anderes von selbst */
  private anstehend = 0;

  constructor(id: string, umgebung: GespraechsUmgebung) {
    this.id = id;
    this.umgebung = umgebung;
  }

  /** Audio vom Mikrofon (16 kHz, mono) */
  nimmAudio(samples: Float32Array): void {
    const aeusserungen = this.umgebung.sprachende.nimm(samples);
    const hoertSprache = this.umgebung.sprachende.hoertSprache();
    // Sprache beginnt: Wiedergabe im Browser stoppen und die alte Runde abbrechen.
    if (hoertSprache && !this.hoerteSprache) {
      this.umgebung.melde({ art: "nutzer_spricht" });
      void this.unterbreche();
    }
    this.hoerteSprache = hoertSprache;
    for (const aeusserung of aeusserungen) void this.neueRunde({ audio: aeusserung });
    // David hat aufgehört zu sprechen, ohne dass eine Äußerung entstand (Geräusch): Unbeantwortetes
    // nachholen, sonst Wartendes ansagen
    if (!hoertSprache && aeusserungen.length === 0) this.machWeiter();
  }

  /** Nummer der laufenden (bzw. letzten) Runde */
  get aktuelleRunde(): number {
    return this.runde;
  }

  /** Meldung der App: wird angesagt, sobald gerade nichts läuft. `anzeige`: kurze Zeile für die Oberfläche. */
  meldeApp(meldung: string, anzeige: string): void {
    this.meldungen.push({ meldung, anzeige });
    this.sageMeldungAn();
  }

  /** Wenn gerade nichts läuft: erst Unbeantwortetes beantworten, dann Meldungen der App ansagen. */
  private machWeiter(): void {
    if (this.laufendeRunde || this.anstehend > 0 || this.hoerteSprache) return;
    if (this.unbeantwortet.length > 0) void this.neueRunde({ nachholen: true });
    else this.sageMeldungAn();
  }

  private sageMeldungAn(): void {
    if (this.laufendeRunde || this.anstehend > 0 || this.hoerteSprache || this.meldungen.length === 0) return;
    void this.neueRunde(this.meldungen.shift()!);
  }

  /** Getippter Text statt Sprache – zum Ausprobieren ohne Mikrofon */
  nimmText(text: string): void {
    void this.neueRunde({ text });
  }

  /** Mikrofon stumm: angefangene Äußerung vergessen */
  stumm(): void {
    this.umgebung.sprachende.zuruecksetzen();
    this.hoerteSprache = false;
  }

  /** Bricht die laufende Runde ab (Knopf „Unterbrechen“ oder neue Äußerung). */
  async unterbreche(): Promise<void> {
    if (!this.laufendeRunde) return;
    const alte = this.runde;
    this.runde++;
    this.umgebung.melde({ art: "unterbrochen", runde: alte });
    await this.sitzungAktiv?.abbrechen().catch(() => {});
    const laufend = this.laufendeRunde;
    await Promise.race([laufend, new Promise((weiter) => setTimeout(weiter, abbruchWartezeitMs))]);
    this.setzeZustand("hoert");
  }

  async beende(): Promise<void> {
    await this.unterbreche();
    this.runde++;
  }

  private async neueRunde(eingabe: Eingabe): Promise<void> {
    this.anstehend++;
    try {
      await this.unterbreche();
    } finally {
      this.anstehend--;
    }
    const runde = ++this.runde;
    const aktuell = () => runde === this.runde;
    const ablauf = this.fuehreRundeAus(runde, eingabe, aktuell).catch((fehler: Error) => {
      if (aktuell()) this.umgebung.melde({ art: "fehler", meldung: fehler.message });
    });
    this.laufendeRunde = ablauf;
    await ablauf;
    if (this.laufendeRunde === ablauf) {
      this.laufendeRunde = null;
      if (aktuell()) this.setzeZustand("hoert");
      this.machWeiter();
    }
  }

  private async fuehreRundeAus(runde: number, eingabe: Eingabe, aktuell: () => boolean): Promise<void> {
    this.aeusserungEnde = Date.now();
    let text: string;
    /** Die Äußerungen, die diese Runde beantwortet */
    let beantwortet: { text: string }[] = [];
    if ("meldung" in eingabe) {
      text = `[Meldung der App]\n${eingabe.meldung}`;
      this.umgebung.melde({ art: "app_meldung", runde, text: eingabe.anzeige, details: text });
    } else {
      if ("audio" in eingabe) {
        this.setzeZustand("erkennt");
        const erkannt = await this.umgebung.erkenner.erkenne(eingabe.audio);
        // Auch wenn David inzwischen weiterspricht: Das Gesagte zählt und kommt in die nächste Runde
        if (erkannt) this.unbeantwortet.push({ text: erkannt });
        this.umgebung.melde({ art: "erkannt", runde, text: erkannt, dauerMs: Date.now() - this.aeusserungEnde });
      } else if ("text" in eingabe) {
        const getippt = eingabe.text.trim();
        if (getippt) this.unbeantwortet.push({ text: getippt });
        this.umgebung.melde({ art: "erkannt", runde, text: getippt, dauerMs: 0 });
      }
      if (!aktuell()) return;
      // Nichts (mehr) zu beantworten – z. B. nur ein Räuspern: einfach weiter zuhören.
      if (this.unbeantwortet.length === 0) return;
      beantwortet = [...this.unbeantwortet];
      text = beantwortet.map((a) => a.text).join(" ");
      // Was davor gesagt und noch nicht beantwortet war, geht mit – sichtbar im Panel
      const frueher = "nachholen" in eingabe ? beantwortet : beantwortet.slice(0, -1);
      if (frueher.length > 0) {
        this.umgebung.melde({
          art: "mitgeschickt",
          runde,
          titel: "nachholen" in eingabe ? "Noch unbeantwortet – jetzt beantwortet" : "Davor Gesagtes mitgeschickt (noch unbeantwortet)",
          text: frueher.map((a) => a.text).join(" "),
        });
      }
    }
    /** Ab jetzt gilt das Gesagte als beantwortet: Das Modell schreibt oder ruft ein Werkzeug auf */
    const angekommen = () => {
      if (beantwortet.length === 0) return;
      this.unbeantwortet = this.unbeantwortet.filter((a) => !beantwortet.includes(a));
      beantwortet = [];
    };
    try {
      await this.antworte(runde, text, aktuell, angekommen, !("meldung" in eingabe));
    } catch (fehler) {
      // Bei einem Fehler nicht endlos nachholen
      angekommen();
      throw fehler;
    }
    if (aktuell()) angekommen();
  }

  /** Schickt den Text an den Sprachassistenten und spricht seine Antwort. `vomNutzer`: Davids Äußerung, keine Meldung. */
  private async antworte(runde: number, eingabeText: string, aktuell: () => boolean, angekommen: () => void, vomNutzer: boolean): Promise<void> {
    let text = eingabeText;

    // Mit der ersten Äußerung erfährt der Sprachassistent, wo der Chat gerade steht
    if (!this.kontextGegeben && this.umgebung.kontext && vomNutzer) {
      this.kontextGegeben = true;
      const stand = this.umgebung.kontext();
      this.umgebung.melde({ art: "mitgeschickt", runde, titel: "Stand des Chats mitgeschickt", text: stand });
      text = `[Stand des Chats]\n${stand}\n\n[Der Nutzer sagt]\n${text}`;
    }

    this.setzeZustand("denkt");
    this.satzSammler = new SatzSammler();
    this.sprechKette = Promise.resolve();
    this.satzNr = 0;
    this.ersterText = null;
    this.ersterTon = null;
    let antwort = "";

    const werkzeuge = new Map<string, Extract<SprachEreignis, { art: "werkzeug" }>>();
    const sitzung = await this.umgebung.sitzung((ereignis) => {
      // Werkzeug-Aufrufe immer zeigen – auch aus einer unterbrochenen Runde, denn ausgeführt sind sie trotzdem
      if (ereignis.art === "tool_start") {
        angekommen();
        const aufruf = { art: "werkzeug" as const, runde, aufrufId: ereignis.aufrufId, name: ereignis.toolName, argumente: ereignis.argumente };
        werkzeuge.set(ereignis.aufrufId, aufruf);
        this.umgebung.melde(aufruf);
        return;
      }
      if (ereignis.art === "tool_ende") {
        const aufruf = werkzeuge.get(ereignis.aufrufId);
        if (aufruf) this.umgebung.melde({ ...aufruf, ende: { erfolgreich: ereignis.erfolgreich, ergebnis: ereignis.ergebnis } });
        return;
      }
      if (!aktuell()) return;
      if (ereignis.art === "agent_schreibt") {
        angekommen();
        antwort += ereignis.textTeil;
        this.ersterText ??= Date.now();
        this.umgebung.melde({ art: "antwort_teil", runde, textTeil: ereignis.textTeil });
        for (const satz of this.satzSammler.nimm(ereignis.textTeil)) this.sprichSpaeter(runde, satz, aktuell);
      } else if (ereignis.art === "verbrauch") {
        this.umgebung.verbrauch(ereignis, runde);
      } else if (ereignis.art === "modell") {
        this.umgebung.melde(ereignis);
      } else if (ereignis.art === "fehler") {
        this.umgebung.melde({ art: "fehler", meldung: ereignis.meldung });
      }
    });
    this.sitzungAktiv = sitzung;
    if (!aktuell()) return;

    await sitzung.sende(text);
    if (!aktuell()) return;
    const rest = this.satzSammler.rest();
    if (rest) this.sprichSpaeter(runde, rest, aktuell);
    await this.sprechKette;
    if (!aktuell()) return;
    this.umgebung.melde({ art: "antwort_fertig", runde, text: antwort.trim() });
    this.umgebung.melde({ art: "zeiten", runde, ersterTextMs: this.abstand(this.ersterText), ersterTonMs: this.abstand(this.ersterTon) });
  }

  /** Sätze werden der Reihe nach gesprochen; der nächste wartet, bis der vorige fertig ist. */
  private sprichSpaeter(runde: number, satz: string, aktuell: () => boolean): void {
    const vorlesbar = fuerSprache(satz);
    if (!/[\p{L}\d]/u.test(vorlesbar)) return;
    const nr = ++this.satzNr;
    this.sprechKette = this.sprechKette.then(async () => {
      if (!aktuell()) return;
      try {
        const { samples, sampleRate } = await this.umgebung.sprecher.sprich(vorlesbar, this.tempo);
        if (!aktuell()) return;
        this.ersterTon ??= Date.now();
        this.umgebung.melde({ art: "audio", runde, nr, text: vorlesbar, wav: alsWav(samples, sampleRate).toString("base64") });
      } catch (fehler) {
        this.umgebung.melde({ art: "fehler", meldung: `Sprechen fehlgeschlagen: ${(fehler as Error).message}` });
      }
    });
  }

  private abstand(zeitpunkt: number | null): number | null {
    return zeitpunkt === null ? null : zeitpunkt - this.aeusserungEnde;
  }

  private setzeZustand(zustand: GespraechsZustand): void {
    this.umgebung.melde({ art: "zustand", zustand });
  }
}
