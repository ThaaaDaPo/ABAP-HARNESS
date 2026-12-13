// Anfangsbestand des Übungspostfachs: ein paar Mails, Termine in den nächsten Werktagen, Aufgaben und ein
// kleines Adressbuch. Die Zeiten hängen vom Tag ab, an dem das Übungspostfach angelegt wird.
// Die Kundenauswertung und ZCL_KUNDEN_SERVICE passen zum Übungssystem des ADT-MCP.
import type { Aufgabe, MailArt, Person, Termin } from "./gegenstelle.ts";
import { alsDatum, alsText, plusMinuten, plusTage, tagesbeginn } from "./zeit.ts";

export const ich = { name: "Ich (Übungspostfach)", email: "ich@beispiel.de" };
export const ichAdresse = `${ich.name} <${ich.email}>`;

export interface SimMail {
  id: string;
  ordner: string;
  art: MailArt;
  datum: string;
  von: string;
  an: string[];
  cc: string[];
  bcc: string[];
  betreff: string;
  text: string;
  ungelesen: boolean;
  wichtig: boolean;
  kennzeichnung: string;
  kategorien: string[];
  /** inhalt: Base64 */
  anhaenge: { name: string; inhalt: string }[];
  entwurf: boolean;
  /** Nur bei Einladungen: der Termin im Kalender */
  einladungZu?: string;
}

export interface SimTermin extends Termin {
  text: string;
}

/** Eine Person im Adressbuch; belegt: werktags gebucht, z. B. "09:00-10:00" */
export interface SimPerson extends Person {
  belegt: string[];
}

export interface Zustand {
  zaehler: number;
  ordner: string[];
  mails: SimMail[];
  termine: SimTermin[];
  aufgaben: Aufgabe[];
  adressbuch: SimPerson[];
}

const person = (name: string, email: string, position: string, abteilung: string, telefon: string, belegt: string[]): SimPerson => ({
  name,
  email,
  position,
  abteilung,
  telefon,
  quelle: "Adressbuch",
  genau: true,
  belegt,
});

const anna = person("Anna Becker", "anna.becker@beispiel.de", "Teamleitung", "IT-Anwendungen SAP", "+49 30 1234-210", ["09:00-10:00", "13:00-14:30"]);
const jonas = person("Jonas Weber", "jonas.weber@beispiel.de", "SAP Basis", "IT-Betrieb", "+49 30 1234-355", ["11:00-12:00", "15:00-16:00"]);
const laura = person("Laura Schmidt", "laura.schmidt@beispiel.de", "Innendienst", "Vertrieb", "+49 30 1234-118", ["08:00-09:30"]);
const michael = person("Michael Wagner", "michael.wagner@beispiel.de", "ABAP-Entwicklung", "IT-Anwendungen SAP", "+49 30 1234-224", ["14:00-15:00"]);
const itService = person("IT-Service", "it-service@beispiel.de", "", "IT-Betrieb", "", []);

const adresse = (p: Person) => `${p.name} <${p.email}>`;

/** Der n-te Werktag nach heute (1 = nächster Werktag) */
function werktag(heute: string, n: number): string {
  let tag = heute;
  for (let gezaehlt = 0; gezaehlt < n; ) {
    tag = plusTage(tag, 1);
    const wochentag = alsDatum(tag).getDay();
    if (wochentag !== 0 && wochentag !== 6) gezaehlt++;
  }
  return tag;
}

const um = (tag: string, uhrzeit: string) => `${tag.slice(0, 10)}T${uhrzeit}:00`;

export function anfangsZustand(jetzt = new Date()): Zustand {
  const nun = alsText(jetzt);
  const heute = tagesbeginn(nun);
  const vor = (minuten: number) => plusMinuten(nun, -minuten);
  const csv = "Kunde;Umsatz November laut Bericht;Umsatz laut Buchhaltung\n4711;12.400,00;14.250,00\n4712;8.100,00;8.100,00\n";

  const mail = (id: string, teil: Partial<SimMail> & Pick<SimMail, "von" | "betreff" | "text" | "datum">): SimMail => ({
    id,
    ordner: "Posteingang",
    art: "mail",
    an: [ichAdresse],
    cc: [],
    bcc: [],
    ungelesen: false,
    wichtig: false,
    kennzeichnung: "",
    kategorien: [],
    anhaenge: [],
    entwurf: false,
    ...teil,
  });

  const termin = (id: string, teil: Partial<SimTermin> & Pick<SimTermin, "betreff" | "start" | "ende">): SimTermin => ({
    id,
    ganztaegig: false,
    ort: "",
    organisator: ich.name,
    besprechung: false,
    ichBinOrganisator: false,
    antwort: "",
    teilnehmer: [],
    optional: [],
    serie: false,
    anzeigenAls: "gebucht",
    kategorien: [],
    erinnerungMinuten: 15,
    text: "",
    ...teil,
  });

  const daily = [1, 2, 3, 4, 5].map((n) =>
    termin(`t-daily-${n}`, {
      betreff: "Daily SAP-Team",
      start: um(werktag(heute, n), "09:15"),
      ende: um(werktag(heute, n), "09:30"),
      ort: "Teams",
      organisator: anna.name,
      besprechung: true,
      antwort: "angenommen",
      teilnehmer: [anna.name, ich.name, michael.name, jonas.name],
    }),
  );

  return {
    zaehler: 100,
    ordner: ["Posteingang", "Posteingang/Projekte", "Entwürfe", "Gesendete Elemente", "Gelöschte Elemente", "Archiv"],
    mails: [
      mail("m1", {
        von: adresse(anna),
        datum: vor(45),
        betreff: "Review ZCL_KUNDEN_SERVICE bis Freitag",
        text: "Hallo,\n\nkannst du dir bitte bis Freitag die Klasse ZCL_KUNDEN_SERVICE ansehen? Mir geht es vor allem um die Fehlerbehandlung in GET_KUNDE.\n\nDanke und Gruß\nAnna",
        ungelesen: true,
        wichtig: true,
      }),
      mail("m2", {
        von: adresse(laura),
        datum: vor(3 * 60),
        betreff: "Kundenauswertung zeigt falsche Umsätze",
        text: "Hallo zusammen,\n\ndie Kundenauswertung zeigt für Kunde 4711 einen anderen Umsatz als die Buchhaltung. Die Werte stehen im Anhang.\nKönnt ihr euch das bis Ende der Woche ansehen?\n\nViele Grüße\nLaura Schmidt",
        ungelesen: true,
        anhaenge: [{ name: "umsaetze-november.csv", inhalt: Buffer.from(csv, "utf8").toString("base64") }],
      }),
      mail("m3", {
        von: adresse(anna),
        datum: vor(26 * 60),
        art: "einladung",
        betreff: "Einladung: Sprint Review",
        text: "Wir schauen uns die Ergebnisse des Sprints an. Bitte Demo der Kundenauswertung vorbereiten.",
        ungelesen: true,
        einladungZu: "t-review",
      }),
      mail("m4", {
        ordner: "Posteingang/Projekte",
        von: adresse(jonas),
        datum: vor(2 * 24 * 60),
        betreff: "Transportfenster diese Woche",
        text: "Hi,\n\ndas Transportfenster nach Q-System ist diese Woche Donnerstag 16 Uhr. Bitte Transporte bis 15 Uhr freigeben.\n\nJonas",
      }),
      mail("m5", {
        von: adresse(itService),
        datum: vor(3 * 24 * 60),
        betreff: "Wartung am Wochenende",
        text: "Am Samstag ist das Entwicklungssystem von 8 bis 14 Uhr wegen Wartung nicht erreichbar.",
      }),
      mail("m6", {
        ordner: "Gesendete Elemente",
        von: ichAdresse,
        an: [adresse(jonas)],
        datum: vor(2 * 24 * 60 - 30),
        betreff: "AW: Transportfenster diese Woche",
        text: "Danke, passt. Ich gebe meine Transporte bis Mittag frei.",
      }),
    ],
    termine: [
      ...daily,
      termin("t-fokus", { betreff: "Fokuszeit Kundenauswertung", start: um(werktag(heute, 1), "10:00"), ende: um(werktag(heute, 1), "12:00") }),
      termin("t-review", {
        betreff: "Sprint Review",
        start: um(werktag(heute, 2), "14:00"),
        ende: um(werktag(heute, 2), "15:00"),
        ort: "Raum 3.14 / Teams",
        organisator: anna.name,
        besprechung: true,
        antwort: "offen",
        anzeigenAls: "mit_vorbehalt",
        teilnehmer: [anna.name, ich.name, michael.name],
        text: "Wir schauen uns die Ergebnisse des Sprints an. Bitte Demo der Kundenauswertung vorbereiten.",
      }),
      termin("t-transport", {
        betreff: "Abstimmung Transporte",
        start: um(werktag(heute, 3), "11:00"),
        ende: um(werktag(heute, 3), "11:30"),
        ort: "Teams",
        besprechung: true,
        ichBinOrganisator: true,
        antwort: "organisiert",
        teilnehmer: [ich.name, jonas.name],
      }),
    ],
    aufgaben: [
      { id: "a1", betreff: "Reisekostenabrechnung einreichen", faellig: werktag(heute, 4), erledigt: false, wichtigkeit: "normal", text: "" },
      { id: "a2", betreff: "Doku ZCL_KUNDEN_SERVICE ergänzen", faellig: null, erledigt: false, wichtigkeit: "niedrig", text: "Methoden GET_KUNDE und PRUEFE_BONITAET beschreiben." },
    ],
    adressbuch: [anna, jonas, laura, michael, itService],
  };
}
