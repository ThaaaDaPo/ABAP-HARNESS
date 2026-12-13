// Übungspostfach statt Outlook: Damit lassen sich Outlook-MCP und Regeln auf dem Privatrechner ausprobieren.
// Der Zustand liegt in einer JSON-Datei, damit alle Outlook-MCP-Prozesse (je Copilot-Sitzung einer) dasselbe
// Postfach sehen und es einen Neustart übersteht. Es verhält sich in den Punkten wie Outlook, auf die die Tools
// bauen: neue id nach dem Verschieben, Gesendetes unter „Gesendete Elemente“, Absage/Aktualisierung nur bei
// eigenen Besprechungen, abgelehnte Einladungen verschwinden aus dem Kalender. Hinaus geht nichts.
import fs from "node:fs";
import path from "node:path";
import { ToolFehler } from "../gemeinsam/mini-server.ts";
import type {
  Aufgabe,
  Belegung,
  EinladungsAntwort,
  Konto,
  Mail,
  MailFilter,
  MailKurz,
  Markierung,
  NeueAufgabe,
  NeueMail,
  NeuerTermin,
  Ordner,
  OutlookGegenstelle,
  Person,
  Termin,
  TerminAenderung,
} from "./gegenstelle.ts";
import { anfangsZustand, ich, ichAdresse, type SimMail, type SimTermin, type Zustand } from "./uebungsdaten.ts";
import { alsDatum, alsText, anzeige, jetzt, plusTage, tagesbeginn } from "./zeit.ts";

/** Wie in outlook.ps1: die festen Ordner, deutsch und englisch */
const bekannteOrdner: Record<string, string> = {
  posteingang: "Posteingang",
  inbox: "Posteingang",
  "gesendete elemente": "Gesendete Elemente",
  gesendet: "Gesendete Elemente",
  "sent items": "Gesendete Elemente",
  entwürfe: "Entwürfe",
  entwuerfe: "Entwürfe",
  drafts: "Entwürfe",
  "gelöschte elemente": "Gelöschte Elemente",
  "geloeschte elemente": "Gelöschte Elemente",
  papierkorb: "Gelöschte Elemente",
  "deleted items": "Gelöschte Elemente",
};

const antwortStatus: Record<EinladungsAntwort, string> = { annehmen: "angenommen", mit_vorbehalt: "mit_vorbehalt", ablehnen: "abgelehnt" };
const antwortBetreff: Record<EinladungsAntwort, string> = { annehmen: "Angenommen", mit_vorbehalt: "Mit Vorbehalt angenommen", ablehnen: "Abgelehnt" };

export class SimulierteGegenstelle implements OutlookGegenstelle {
  private datei: string;

  constructor(datei: string) {
    this.datei = datei;
  }

  private lade(): Zustand {
    if (!fs.existsSync(this.datei)) {
      const zustand = anfangsZustand();
      this.speichere(zustand);
      return zustand;
    }
    return JSON.parse(fs.readFileSync(this.datei, "utf8"));
  }

  private speichere(zustand: Zustand): void {
    fs.mkdirSync(path.dirname(this.datei), { recursive: true });
    fs.writeFileSync(this.datei, JSON.stringify(zustand, null, 2));
  }

  /** Lädt, ändert und speichert in einem Schritt */
  private aendere<T>(aenderung: (z: Zustand) => T): T {
    const zustand = this.lade();
    const ergebnis = aenderung(zustand);
    this.speichere(zustand);
    return ergebnis;
  }

  private neueId(z: Zustand, vorsilbe: string): string {
    z.zaehler++;
    return `${vorsilbe}${z.zaehler}`;
  }

  private ordnerPfad(z: Zustand, eingabe: string): string {
    const teile = eingabe.split(/[/\\]/).map((t) => t.trim()).filter(Boolean);
    if (teile.length === 0) return "Posteingang";
    teile[0] = bekannteOrdner[teile[0].toLowerCase()] ?? teile[0];
    let pfad = "";
    for (const teil of teile) {
      const gesucht = pfad ? `${pfad}/${teil}` : teil;
      const gefunden = z.ordner.find((o) => o.toLowerCase() === gesucht.toLowerCase());
      if (!gefunden) throw new ToolFehler(`Den Ordner '${teil}' gibt es unter '${pfad || "dem Postfach"}' nicht. ordner_auflisten zeigt alle Ordner.`);
      pfad = gefunden;
    }
    return pfad;
  }

  private mail(z: Zustand, id: string): SimMail {
    const mail = z.mails.find((m) => m.id === id);
    if (!mail) throw new ToolFehler("Zu dieser id gibt es in Outlook nichts (mehr) – vielleicht verschoben oder gelöscht. Bitte neu suchen.");
    return mail;
  }

  private termin(z: Zustand, id: string): SimTermin {
    const termin = z.termine.find((t) => t.id === id);
    if (!termin) throw new ToolFehler("Zu dieser id gibt es in Outlook nichts (mehr) – vielleicht verschoben oder gelöscht. Bitte neu suchen.");
    return termin;
  }

  /** Wie Outlook beim Senden: volle Adresse oder eindeutiger Name im Adressbuch */
  private pruefeEmpfaenger(z: Zustand, empfaenger: string[]): void {
    const unbekannt = empfaenger.filter((e) => {
      if (/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(e) || /<[^@\s<>]+@[^@\s<>]+>$/.test(e)) return false;
      return z.adressbuch.filter((p) => p.name.toLowerCase() === e.toLowerCase()).length !== 1;
    });
    if (unbekannt.length) {
      throw new ToolFehler(`Diese Empfänger kennt Outlook nicht eindeutig: ${unbekannt.join(", ")}. Mit person_finden die Adresse suchen und die volle E-Mail-Adresse angeben.`);
    }
  }

  /** Was Outlook selbst hinausschickt (Einladung, Antwort, Absage), landet wie dort in „Gesendete Elemente“. */
  private gesendet(z: Zustand, an: string[], betreff: string, text = ""): void {
    z.mails.push({
      id: this.neueId(z, "m"),
      ordner: "Gesendete Elemente",
      art: "mail",
      datum: jetzt(),
      von: ichAdresse,
      an,
      cc: [],
      bcc: [],
      betreff,
      text,
      ungelesen: false,
      wichtig: false,
      kennzeichnung: "",
      kategorien: [],
      anhaenge: [],
      entwurf: false,
    });
  }

  private kurz(m: SimMail): MailKurz {
    const vorschau = m.text.replace(/\s+/g, " ").trim();
    return {
      id: m.id,
      art: m.art,
      datum: m.datum,
      von: m.von,
      betreff: m.betreff,
      ungelesen: m.ungelesen,
      anhaenge: m.anhaenge.length,
      wichtig: m.wichtig,
      kennzeichnung: m.kennzeichnung,
      kategorien: m.kategorien,
      vorschau: vorschau.length > 160 ? `${vorschau.slice(0, 160)}…` : vorschau,
    };
  }

  async konto(): Promise<Konto> {
    return { name: ich.name, email: ich.email, postfach: "Übungspostfach", version: "Übungspostfach (ohne Outlook)" };
  }

  async ordner(): Promise<Ordner[]> {
    const z = this.lade();
    return z.ordner.map((pfad) => {
      const darin = z.mails.filter((m) => m.ordner === pfad);
      return { pfad, ungelesen: darin.filter((m) => m.ungelesen).length, gesamt: darin.length };
    });
  }

  async sucheMails(filter: MailFilter): Promise<MailKurz[]> {
    const z = this.lade();
    const ordner = this.ordnerPfad(z, filter.ordner);
    const text = filter.text.toLowerCase();
    const von = filter.von.toLowerCase();
    return z.mails
      .filter((m) => m.ordner === ordner)
      .filter((m) => !text || m.betreff.toLowerCase().includes(text) || m.text.toLowerCase().includes(text))
      .filter((m) => !von || m.von.toLowerCase().includes(von))
      .filter((m) => !filter.nurUngelesen || m.ungelesen)
      .filter((m) => (!filter.seit || m.datum >= filter.seit) && (!filter.bis || m.datum <= filter.bis))
      .sort((a, b) => b.datum.localeCompare(a.datum))
      .slice(0, filter.anzahl)
      .map((m) => this.kurz(m));
  }

  async leseMail(id: string): Promise<Mail> {
    const m = this.mail(this.lade(), id);
    return {
      ...this.kurz(m),
      an: m.an,
      cc: m.cc,
      text: m.text,
      anhangListe: m.anhaenge.map((a, i) => ({ nr: i + 1, name: a.name, groesse: Buffer.from(a.inhalt, "base64").length })),
      ordner: m.ordner,
      entwurf: m.entwurf,
    };
  }

  async speichereAnhang(id: string, nr: number, ziel: string): Promise<void> {
    const anhang = this.mail(this.lade(), id).anhaenge[nr - 1];
    if (!anhang) throw new ToolFehler(`Die Mail hat keinen Anhang Nr. ${nr}.`);
    fs.writeFileSync(ziel, Buffer.from(anhang.inhalt, "base64"));
  }

  async erstelleMail(neu: NeueMail, senden: boolean): Promise<string | null> {
    return this.aendere((z) => {
      let { an, cc, betreff, text } = neu;
      const anhaenge = neu.anhaenge.map((datei) => ({ name: path.basename(datei), inhalt: fs.readFileSync(datei).toString("base64") }));
      if (neu.antwortAuf) {
        const original = this.mail(z, neu.antwortAuf);
        const nichtIch = (adresse: string) => !adresse.includes(ich.email) && adresse !== ich.name;
        if (neu.art === "weiterleiten") {
          betreff ||= `WG: ${original.betreff}`;
          anhaenge.unshift(...original.anhaenge);
        } else {
          betreff ||= `AW: ${original.betreff}`;
          an = [original.von, ...(neu.art === "allen_antworten" ? original.an.filter(nichtIch) : []), ...an];
          if (neu.art === "allen_antworten") cc = [...original.cc.filter(nichtIch), ...cc];
        }
        text = `${text}\n\n-----Ursprüngliche Nachricht-----\nVon: ${original.von}\nGesendet: ${anzeige(original.datum)}\nBetreff: ${original.betreff}\n\n${original.text}`;
      }
      if (senden) {
        if (an.length + cc.length + neu.bcc.length === 0) throw new ToolFehler("Die Mail hat keinen Empfänger.");
        this.pruefeEmpfaenger(z, [...an, ...cc, ...neu.bcc]);
      }
      const id = this.neueId(z, "m");
      z.mails.push({
        id,
        ordner: senden ? "Gesendete Elemente" : "Entwürfe",
        art: "mail",
        datum: jetzt(),
        von: ichAdresse,
        an,
        cc,
        bcc: neu.bcc,
        betreff,
        // Im Übungspostfach nur Text: HTML-Tags entfernen
        text: neu.format === "html" ? text.replace(/<[^>]+>/g, "") : text,
        ungelesen: false,
        wichtig: neu.wichtigkeit === "hoch",
        kennzeichnung: "",
        kategorien: [],
        anhaenge,
        entwurf: !senden,
      });
      return senden ? null : id;
    });
  }

  async verschiebeMail(id: string, ordner: string): Promise<string> {
    return this.aendere((z) => {
      const mail = this.mail(z, id);
      mail.ordner = this.ordnerPfad(z, ordner);
      // Wie in Outlook: Verschoben heißt neue id
      mail.id = this.neueId(z, "m");
      return mail.id;
    });
  }

  async markiereMail(id: string, markierung: Markierung): Promise<void> {
    this.aendere((z) => {
      const mail = this.mail(z, id);
      if (markierung.gelesen !== null) mail.ungelesen = !markierung.gelesen;
      if (markierung.kennzeichnung) mail.kennzeichnung = { setzen: "gesetzt", erledigt: "erledigt", entfernen: "" }[markierung.kennzeichnung];
      if (markierung.kategorien !== null) mail.kategorien = markierung.kategorien;
    });
  }

  async loescheMail(id: string): Promise<void> {
    this.aendere((z) => {
      const mail = this.mail(z, id);
      if (mail.ordner === "Gelöschte Elemente") z.mails = z.mails.filter((m) => m !== mail);
      else mail.ordner = "Gelöschte Elemente";
    });
  }

  async legeOrdnerAn(pfad: string): Promise<void> {
    this.aendere((z) => {
      const teile = pfad.split(/[/\\]/).map((t) => t.trim()).filter(Boolean);
      if (teile.length === 0) throw new ToolFehler("Bitte den Pfad des neuen Ordners angeben, z. B. Posteingang/Projekte.");
      const eltern = teile.length > 1 ? this.ordnerPfad(z, teile.slice(0, -1).join("/")) : "";
      const neu = eltern ? `${eltern}/${teile.at(-1)}` : teile[0];
      if (z.ordner.some((o) => o.toLowerCase() === neu.toLowerCase())) throw new ToolFehler(`Den Ordner '${teile.at(-1)}' gibt es dort schon.`);
      z.ordner.push(neu);
    });
  }

  async termine(von: string, bis: string): Promise<Termin[]> {
    return this.lade()
      .termine.filter((t) => t.start < bis && t.ende > von)
      .sort((a, b) => a.start.localeCompare(b.start))
      .map(({ text: _text, ...t }) => t);
  }

  async leseTermin(id: string): Promise<Termin> {
    return { ...this.termin(this.lade(), id) };
  }

  async legeTerminAn(neu: NeuerTermin): Promise<string> {
    return this.aendere((z) => {
      const besprechung = neu.teilnehmer.length + neu.optional.length > 0;
      if (besprechung) this.pruefeEmpfaenger(z, [...neu.teilnehmer, ...neu.optional]);
      const id = this.neueId(z, "t");
      z.termine.push({
        id,
        betreff: neu.betreff,
        start: neu.start,
        ende: neu.ende,
        ganztaegig: neu.ganztaegig,
        ort: neu.ort,
        organisator: ich.name,
        besprechung,
        ichBinOrganisator: besprechung,
        antwort: besprechung ? "organisiert" : "",
        teilnehmer: besprechung ? [ich.name, ...neu.teilnehmer] : [],
        optional: neu.optional,
        serie: false,
        anzeigenAls: neu.anzeigenAls ?? "gebucht",
        kategorien: neu.kategorien,
        erinnerungMinuten: neu.erinnerungMinuten === null ? 15 : neu.erinnerungMinuten < 0 ? null : neu.erinnerungMinuten,
        text: neu.text,
      });
      if (besprechung) this.gesendet(z, [...neu.teilnehmer, ...neu.optional], neu.betreff, `Einladung: ${anzeige(neu.start)}\n\n${neu.text}`);
      return id;
    });
  }

  async aendereTermin(id: string, a: TerminAenderung): Promise<boolean> {
    return this.aendere((z) => {
      const t = this.termin(z, id);
      const inhalt = a.betreff !== null || a.start !== null || a.ende !== null || a.ort !== null || a.text !== null;
      if (t.besprechung && !t.ichBinOrganisator && inhalt) {
        throw new ToolFehler(
          `Das ist eine Besprechung von ${t.organisator} – Betreff, Zeit, Ort und Text ändert nur der Organisator. Antworten geht mit einladung_beantworten (einen Vorschlag in den Text schreiben).`,
        );
      }
      if (a.betreff !== null) t.betreff = a.betreff;
      if (a.start !== null) {
        // Wie Outlook: neuer Beginn verschiebt das Ende mit
        const dauer = alsDatum(t.ende).getTime() - alsDatum(t.start).getTime();
        t.start = a.start;
        t.ende = alsText(new Date(alsDatum(a.start).getTime() + dauer));
      }
      if (a.ende !== null) t.ende = a.ende;
      if (a.ort !== null) t.ort = a.ort;
      if (a.text !== null) t.text = a.text;
      if (a.erinnerungMinuten !== null) t.erinnerungMinuten = a.erinnerungMinuten < 0 ? null : a.erinnerungMinuten;
      if (a.anzeigenAls !== null) t.anzeigenAls = a.anzeigenAls;
      if (a.kategorien !== null) t.kategorien = a.kategorien;
      const senden = t.ichBinOrganisator && inhalt;
      if (senden) this.gesendet(z, t.teilnehmer.filter((n) => n !== ich.name), `Aktualisiert: ${t.betreff}`, `Neu: ${anzeige(t.start)}`);
      return senden;
    });
  }

  async loescheTermin(id: string, absageText: string): Promise<boolean> {
    return this.aendere((z) => {
      const t = this.termin(z, id);
      if (t.besprechung && !t.ichBinOrganisator) {
        throw new ToolFehler(`Das ist eine Besprechung von ${t.organisator}. Absagen geht mit einladung_beantworten (antwort: ablehnen).`);
      }
      z.termine = z.termine.filter((x) => x !== t);
      if (!t.ichBinOrganisator) return false;
      this.gesendet(z, t.teilnehmer.filter((n) => n !== ich.name), `Abgesagt: ${t.betreff}`, absageText);
      return true;
    });
  }

  async beantworteEinladung(id: string, antwort: EinladungsAntwort, text: string): Promise<string> {
    return this.aendere((z) => {
      const mail = z.mails.find((m) => m.id === id);
      if (mail && !mail.einladungZu) throw new ToolFehler("Das ist weder ein Termin noch eine Einladung.");
      const t = this.termin(z, mail?.einladungZu ?? id);
      if (!t.besprechung || t.ichBinOrganisator) throw new ToolFehler("Das ist keine Einladung an dich (eigener Termin oder eigene Besprechung).");
      t.antwort = antwortStatus[antwort];
      t.anzeigenAls = antwort === "mit_vorbehalt" ? "mit_vorbehalt" : "gebucht";
      // Wie Outlook: Abgelehnte Termine verschwinden aus dem Kalender, die Einladung aus dem Posteingang.
      if (antwort === "ablehnen") z.termine = z.termine.filter((x) => x !== t);
      const einladung = mail ?? z.mails.find((m) => m.einladungZu === t.id);
      if (einladung) einladung.ordner = "Gelöschte Elemente";
      this.gesendet(z, [t.organisator], `${antwortBetreff[antwort]}: ${t.betreff}`, text);
      return t.betreff;
    });
  }

  async belegung(personen: string[], von: string): Promise<Belegung[]> {
    const z = this.lade();
    const tag0 = tagesbeginn(von);
    return personen.map((eingabe) => {
      const suche = eingabe.toLowerCase();
      const treffer = z.adressbuch.filter((p) => p.email.toLowerCase() === suche || p.name.toLowerCase() === suche);
      if (treffer.length !== 1) return { person: eingabe, zeichen: null, fehler: "im Adressbuch nicht eindeutig gefunden" };
      const bereiche = treffer[0].belegt.map((b) => b.split("-").map((u) => Number(u.slice(0, 2)) * 60 + Number(u.slice(3, 5))));
      // 30 Tage, je halbe Stunde ein Zeichen – wie Recipient.FreeBusy in Outlook
      let zeichen = "";
      for (let tag = 0; tag < 30; tag++) {
        const wochentag = alsDatum(plusTage(tag0, tag)).getDay();
        for (let halbe = 0; halbe < 48; halbe++) {
          const minute = halbe * 30;
          const gebucht = wochentag !== 0 && wochentag !== 6 && bereiche.some(([b, e]) => minute >= b && minute < e);
          zeichen += gebucht ? "2" : "0";
        }
      }
      return { person: eingabe, zeichen };
    });
  }

  async findePerson(name: string): Promise<Person[]> {
    const suche = name.toLowerCase();
    return this.lade()
      .adressbuch.filter((p) => p.name.toLowerCase().includes(suche) || p.email.toLowerCase().includes(suche))
      .map(({ belegt: _belegt, ...p }) => p);
  }

  async aufgaben(auchErledigte: boolean): Promise<Aufgabe[]> {
    return this.lade().aufgaben.filter((a) => auchErledigte || !a.erledigt);
  }

  async legeAufgabeAn(neu: NeueAufgabe): Promise<string> {
    return this.aendere((z) => {
      const id = this.neueId(z, "a");
      z.aufgaben.push({ id, ...neu, erledigt: false });
      return id;
    });
  }

  async erledigeAufgabe(id: string): Promise<string> {
    return this.aendere((z) => {
      const aufgabe = z.aufgaben.find((a) => a.id === id);
      if (!aufgabe) throw new ToolFehler("Zu dieser id gibt es in Outlook nichts (mehr) – vielleicht verschoben oder gelöscht. Bitte neu suchen.");
      aufgabe.erledigt = true;
      return aufgabe.betreff;
    });
  }

  async beenden(): Promise<void> {}
}

