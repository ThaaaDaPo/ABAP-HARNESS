// Die Gegenstelle des Outlook-MCP ist austauschbar wie beim ADT-MCP: das klassische Outlook über COM
// (outlook-gegenstelle.ts mit outlook.ps1) oder ein Übungspostfach für den Privatrechner
// (simulierte-gegenstelle.ts). Die Tools in werkzeuge.ts kennen nur diese Schnittstelle.
//
// Zeiten sind immer Ortszeit im Format yyyy-MM-ddTHH:mm:ss (zeit.ts). Ids sind die von Outlook (EntryID);
// ein einzelner Termin einer Serie hat die Id „<EntryID der Serie>|<Beginn>“.

export interface Konto {
  name: string;
  email: string;
  /** Name des Postfachs (oberster Ordner) */
  postfach: string;
  /** Outlook-Version, z. B. 16.0.0.17928 */
  version: string;
}

export interface Ordner {
  /** Pfad mit /, z. B. Posteingang/Projekte */
  pfad: string;
  ungelesen: number;
  gesamt: number;
}

export interface MailFilter {
  /** Pfad wie in Ordner; leer = Posteingang */
  ordner: string;
  /** Kommt in Betreff oder Text vor */
  text: string;
  /** Kommt in Name oder Adresse des Absenders vor */
  von: string;
  nurUngelesen: boolean;
  seit: string | null;
  bis: string | null;
  anzahl: number;
}

export type MailArt = "mail" | "einladung" | "absage" | "antwort";

export interface MailKurz {
  id: string;
  art: MailArt;
  datum: string;
  /** „Name <adresse>“ */
  von: string;
  betreff: string;
  ungelesen: boolean;
  anhaenge: number;
  wichtig: boolean;
  /** "" | gesetzt | erledigt */
  kennzeichnung: string;
  kategorien: string[];
  /** Anfang des Textes, eine Zeile */
  vorschau: string;
}

export interface Mail extends MailKurz {
  an: string[];
  cc: string[];
  /** Nur Text (ohne HTML) */
  text: string;
  anhangListe: { nr: number; name: string; groesse: number }[];
  ordner: string;
  /** Noch nicht gesendet */
  entwurf: boolean;
}

export type AntwortArt = "antworten" | "allen_antworten" | "weiterleiten";

export interface NeueMail {
  an: string[];
  cc: string[];
  bcc: string[];
  betreff: string;
  text: string;
  /** "text": Zeilen werden zu Absätzen; "html": text ist HTML */
  format: "text" | "html";
  /** Absolute Pfade */
  anhaenge: string[];
  wichtigkeit: "niedrig" | "normal" | "hoch";
  /** Antwort oder Weiterleitung auf diese Mail: der Text kommt über das Zitat */
  antwortAuf: string | null;
  art: AntwortArt | null;
}

export interface Markierung {
  gelesen: boolean | null;
  kennzeichnung: "setzen" | "erledigt" | "entfernen" | null;
  /** Ersetzt die Kategorien; [] entfernt alle */
  kategorien: string[] | null;
}

export type AnzeigenAls = "frei" | "mit_vorbehalt" | "gebucht" | "abwesend" | "woanders";

export interface Termin {
  id: string;
  betreff: string;
  start: string;
  ende: string;
  ganztaegig: boolean;
  ort: string;
  organisator: string;
  /** Mit Teilnehmern (eigene oder fremde Besprechung) */
  besprechung: boolean;
  ichBinOrganisator: boolean;
  /** Meine Antwort: "", angenommen, mit_vorbehalt, abgelehnt, offen, organisiert */
  antwort: string;
  teilnehmer: string[];
  optional: string[];
  serie: boolean;
  anzeigenAls: AnzeigenAls;
  kategorien: string[];
  erinnerungMinuten: number | null;
  /** Nur bei termin_lesen */
  text?: string;
}

export interface NeuerTermin {
  betreff: string;
  start: string;
  ende: string;
  ganztaegig: boolean;
  ort: string;
  text: string;
  /** null = Outlook-Standard, -1 = keine Erinnerung */
  erinnerungMinuten: number | null;
  anzeigenAls: AnzeigenAls | null;
  kategorien: string[];
  /** Nicht leer: Besprechung – die Einladung geht sofort hinaus */
  teilnehmer: string[];
  optional: string[];
}

/** Was termin_aendern ändern darf; null = bleibt */
export interface TerminAenderung {
  betreff: string | null;
  start: string | null;
  ende: string | null;
  ort: string | null;
  text: string | null;
  erinnerungMinuten: number | null;
  anzeigenAls: AnzeigenAls | null;
  kategorien: string[] | null;
}

export type EinladungsAntwort = "annehmen" | "mit_vorbehalt" | "ablehnen";

/**
 * Frei/Gebucht einer anderen Person ab Mitternacht des Tages von `von`, je 30 Minuten ein Zeichen:
 * 0 frei, 1 mit Vorbehalt, 2 gebucht, 3 abwesend, 4 woanders. Null, wenn es nicht zu lesen war.
 */
export interface Belegung {
  person: string;
  zeichen: string | null;
  fehler?: string;
}

export interface Person {
  name: string;
  email: string;
  quelle: "Adressbuch" | "Kontakte";
  abteilung: string;
  position: string;
  telefon: string;
  /** false: kein eindeutiger Treffer, sondern der ähnlichste Eintrag im Adressbuch */
  genau: boolean;
}

export interface Aufgabe {
  id: string;
  betreff: string;
  faellig: string | null;
  erledigt: boolean;
  wichtigkeit: "niedrig" | "normal" | "hoch";
  text: string;
}

export interface NeueAufgabe {
  betreff: string;
  faellig: string | null;
  text: string;
  wichtigkeit: "niedrig" | "normal" | "hoch";
}

export interface OutlookGegenstelle {
  konto(): Promise<Konto>;
  ordner(): Promise<Ordner[]>;
  /** Neueste zuerst */
  sucheMails(filter: MailFilter): Promise<MailKurz[]>;
  leseMail(id: string): Promise<Mail>;
  /** Speichert Anhang Nr. `nr` (ab 1) unter dem absoluten Pfad `ziel`. */
  speichereAnhang(id: string, nr: number, ziel: string): Promise<void>;
  /** Legt einen Entwurf an (Ergebnis: seine Id) oder sendet sofort (Ergebnis: null). */
  erstelleMail(mail: NeueMail, senden: boolean): Promise<string | null>;
  /** Ergebnis: die neue Id (sie ändert sich beim Verschieben) */
  verschiebeMail(id: string, ordner: string): Promise<string>;
  markiereMail(id: string, markierung: Markierung): Promise<void>;
  /** In den Ordner „Gelöschte Elemente“ */
  loescheMail(id: string): Promise<void>;
  legeOrdnerAn(pfad: string): Promise<void>;
  /** Termine, die sich mit [von, bis) überschneiden, nach Beginn; Serien aufgelöst */
  termine(von: string, bis: string): Promise<Termin[]>;
  leseTermin(id: string): Promise<Termin>;
  /** Ergebnis: Id des Termins */
  legeTerminAn(termin: NeuerTermin): Promise<string>;
  /** Bei eigener Besprechung mit Teilnehmern geht eine Aktualisierung hinaus (Ergebnis true). */
  aendereTermin(id: string, aenderung: TerminAenderung): Promise<boolean>;
  /** Bei eigener Besprechung mit Teilnehmern geht eine Absage hinaus (Ergebnis true). */
  loescheTermin(id: string, absageText: string): Promise<boolean>;
  /** `id`: der Termin oder die Einladungs-Mail. Ergebnis: Betreff der Besprechung */
  beantworteEinladung(id: string, antwort: EinladungsAntwort, text: string): Promise<string>;
  belegung(personen: string[], von: string): Promise<Belegung[]>;
  findePerson(name: string): Promise<Person[]>;
  aufgaben(auchErledigte: boolean): Promise<Aufgabe[]>;
  legeAufgabeAn(aufgabe: NeueAufgabe): Promise<string>;
  erledigeAufgabe(id: string): Promise<string>;
  beenden(): Promise<void>;
}
