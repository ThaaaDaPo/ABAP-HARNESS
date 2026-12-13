// Das klassische Outlook über COM: jede Methode ein Auftrag an outlook.ps1 (über bruecke.ts).
// Hier wird nichts entschieden – Prüfungen stehen in werkzeuge.ts, die COM-Aufrufe im Skript.
import { PowerShellBruecke } from "./bruecke.ts";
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

/** PowerShell gibt eine Liste mit einem Element gern als einzelnes Objekt zurück und eine leere als null. */
function liste<T>(wert: unknown): T[] {
  if (wert === null || wert === undefined) return [];
  return (Array.isArray(wert) ? wert : [wert]) as T[];
}

/** Dasselbe für Listen in einem Objekt (Kategorien, Teilnehmer …) */
function mitListen<T extends object>(wert: T, felder: (keyof T)[]): T {
  const kopie = { ...wert } as Record<keyof T, unknown>;
  for (const feld of felder) kopie[feld] = liste(kopie[feld]);
  return kopie as T;
}

const mailListen: (keyof MailKurz)[] = ["kategorien"];
const terminListen: (keyof Termin)[] = ["teilnehmer", "optional", "kategorien"];

export class OutlookComGegenstelle implements OutlookGegenstelle {
  private bruecke: PowerShellBruecke;

  constructor(bruecke = new PowerShellBruecke()) {
    this.bruecke = bruecke;
  }

  konto(): Promise<Konto> {
    return this.bruecke.rufe("konto");
  }

  async ordner(): Promise<Ordner[]> {
    return liste(await this.bruecke.rufe("ordner"));
  }

  async sucheMails(filter: MailFilter): Promise<MailKurz[]> {
    return liste<MailKurz>(await this.bruecke.rufe("mails_suchen", filter)).map((m) => mitListen(m, mailListen));
  }

  async leseMail(id: string): Promise<Mail> {
    const mail = await this.bruecke.rufe<Mail>("mail_lesen", { id });
    return mitListen<Mail>(mail, ["kategorien", "an", "cc", "anhangListe"]);
  }

  async speichereAnhang(id: string, nr: number, ziel: string): Promise<void> {
    await this.bruecke.rufe("anhang_speichern", { id, nr, ziel });
  }

  async erstelleMail(mail: NeueMail, senden: boolean): Promise<string | null> {
    const { id } = await this.bruecke.rufe<{ id: string | null }>("mail_erstellen", { ...mail, senden });
    return id;
  }

  async verschiebeMail(id: string, ordner: string): Promise<string> {
    return (await this.bruecke.rufe<{ id: string }>("mail_verschieben", { id, ordner })).id;
  }

  async markiereMail(id: string, markierung: Markierung): Promise<void> {
    await this.bruecke.rufe("mail_markieren", { id, ...markierung });
  }

  async loescheMail(id: string): Promise<void> {
    await this.bruecke.rufe("mail_loeschen", { id });
  }

  async legeOrdnerAn(pfad: string): Promise<void> {
    await this.bruecke.rufe("ordner_anlegen", { pfad });
  }

  async termine(von: string, bis: string): Promise<Termin[]> {
    return liste<Termin>(await this.bruecke.rufe("termine", { von, bis })).map((t) => mitListen(t, terminListen));
  }

  async leseTermin(id: string): Promise<Termin> {
    return mitListen(await this.bruecke.rufe<Termin>("termin_lesen", { id }), terminListen);
  }

  async legeTerminAn(termin: NeuerTermin): Promise<string> {
    return (await this.bruecke.rufe<{ id: string }>("termin_anlegen", termin)).id;
  }

  async aendereTermin(id: string, aenderung: TerminAenderung): Promise<boolean> {
    return (await this.bruecke.rufe<{ gesendet: boolean }>("termin_aendern", { id, ...aenderung })).gesendet;
  }

  async loescheTermin(id: string, absageText: string): Promise<boolean> {
    return (await this.bruecke.rufe<{ gesendet: boolean }>("termin_loeschen", { id, text: absageText })).gesendet;
  }

  async beantworteEinladung(id: string, antwort: EinladungsAntwort, text: string): Promise<string> {
    return (await this.bruecke.rufe<{ betreff: string }>("einladung_beantworten", { id, antwort, text })).betreff;
  }

  async belegung(personen: string[], von: string): Promise<Belegung[]> {
    return liste(await this.bruecke.rufe("belegung", { personen, von }));
  }

  async findePerson(name: string): Promise<Person[]> {
    return liste(await this.bruecke.rufe("person_finden", { name }));
  }

  async aufgaben(auchErledigte: boolean): Promise<Aufgabe[]> {
    return liste(await this.bruecke.rufe("aufgaben", { auchErledigte }));
  }

  async legeAufgabeAn(aufgabe: NeueAufgabe): Promise<string> {
    return (await this.bruecke.rufe<{ id: string }>("aufgabe_anlegen", aufgabe)).id;
  }

  async erledigeAufgabe(id: string): Promise<string> {
    return (await this.bruecke.rufe<{ betreff: string }>("aufgabe_erledigen", { id })).betreff;
  }

  beenden(): Promise<void> {
    return this.bruecke.beenden();
  }
}
