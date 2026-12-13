// Tools für Mails und Ordner: suchen, lesen, Anhänge speichern, Entwurf, senden, ordnen; dazu person_finden
// für Adressen. Senden heißt mail_senden und sonst nichts – so lässt sich genau dieser Schritt per Regel auf
// „Freigabe nötig“ stellen, und die Freigabe-Karte zeigt Empfänger, Betreff und Text.
import fs from "node:fs";
import { ToolFehler, type ToolDefinition } from "../gemeinsam/mini-server.ts";
import { anhangPfade, anhangZiel, anzeigePfad, groesse, jaNein, liste, listeOderNull, pflicht, text, wahl, zahl, type OutlookKontext } from "./eingaben.ts";
import type { AntwortArt, Mail, MailKurz, NeueMail } from "./gegenstelle.ts";
import { anzeige, leseBis, leseZeit } from "./zeit.ts";

type HoleKontext = () => Promise<OutlookKontext>;

const antwortArten = ["antworten", "allen_antworten", "weiterleiten"] as const;
const wichtigkeiten = ["niedrig", "normal", "hoch"] as const;

const artText: Record<string, string> = { einladung: "Einladung", absage: "Absage", antwort: "Antwort auf Einladung" };

function mailZeile(m: MailKurz): string {
  const merkmale = [
    m.ungelesen ? "ungelesen" : "",
    artText[m.art] ?? "",
    m.wichtig ? "wichtig" : "",
    m.anhaenge > 0 ? `${m.anhaenge} Anhang${m.anhaenge === 1 ? "" : "e"}` : "",
    m.kennzeichnung ? `Kennzeichnung ${m.kennzeichnung}` : "",
    m.kategorien.length > 0 ? `Kategorien ${m.kategorien.join(", ")}` : "",
  ].filter(Boolean);
  const kopf = `- ${m.datum ? anzeige(m.datum) : "ohne Datum"} · ${m.von || "(kein Absender)"} · ${m.betreff || "(kein Betreff)"}`;
  return `${kopf}${merkmale.length ? ` [${merkmale.join(", ")}]` : ""}\n  id: ${m.id}${m.vorschau ? `\n  ${m.vorschau}` : ""}`;
}

function mailText(m: Mail): string {
  const zeilen = [
    `Betreff: ${m.betreff || "(kein Betreff)"}`,
    `Von: ${m.von || "(kein Absender)"}`,
    m.an.length ? `An: ${m.an.join("; ")}` : "",
    m.cc.length ? `Cc: ${m.cc.join("; ")}` : "",
    m.datum ? `Datum: ${anzeige(m.datum)}` : "",
    `Ordner: ${m.ordner}`,
    m.entwurf ? "Entwurf – noch nicht gesendet." : "",
    m.wichtig ? "Wichtigkeit: hoch" : "",
    m.kennzeichnung ? `Kennzeichnung: ${m.kennzeichnung}` : "",
    m.kategorien.length ? `Kategorien: ${m.kategorien.join(", ")}` : "",
    m.anhangListe.length ? `Anhänge: ${m.anhangListe.map((a) => `${a.nr}. ${a.name} (${groesse(a.groesse)})`).join(", ")} – speichern mit anhang_speichern` : "",
    m.art === "einladung" ? "Das ist eine Einladung – beantworten mit einladung_beantworten (id dieser Mail)." : "",
    `id: ${m.id}`,
  ].filter(Boolean);
  return `${zeilen.join("\n")}\n\n${m.text.trim() || "(kein Text)"}`;
}

/** Was entwurf_erstellen und mail_senden gemeinsam prüfen */
function neueMail(k: OutlookKontext, a: Record<string, any>, senden: boolean): NeueMail {
  const antwortAuf = text(a.antwort_auf) || null;
  const art: AntwortArt | null = antwortAuf ? (wahl(a.art, antwortArten, "art") ?? "antworten") : null;
  const mail: NeueMail = {
    an: liste(a.an),
    cc: liste(a.cc),
    bcc: liste(a.bcc),
    betreff: text(a.betreff),
    text: String(a.text ?? ""),
    format: wahl(a.format, ["text", "html"] as const, "format") ?? "text",
    anhaenge: anhangPfade(k, a.anhaenge),
    wichtigkeit: wahl(a.wichtigkeit, wichtigkeiten, "wichtigkeit") ?? "normal",
    antwortAuf,
    art,
  };
  if (!antwortAuf && !mail.betreff) throw new ToolFehler("Bitte betreff angeben.");
  if (senden && (art === null || art === "weiterleiten") && mail.an.length === 0) {
    throw new ToolFehler(art === "weiterleiten" ? "Weiterleiten: Bitte an angeben." : "Bitte an angeben (E-Mail-Adressen; Namen findet person_finden).");
  }
  if (senden && !antwortAuf && !mail.text.trim()) throw new ToolFehler("Bitte text angeben.");
  return mail;
}

function empfaengerText(mail: NeueMail): string {
  const alle = [...mail.an, ...mail.cc.map((c) => `${c} (Cc)`), ...mail.bcc.map((b) => `${b} (Bcc)`)];
  return alle.length ? alle.join(", ") : "";
}

/**
 * Was die Mail ist und an wen sie geht – auch bei Antworten, deren Empfänger Outlook selbst setzt.
 * Steht im Ergebnis, damit im Chat sichtbar ist, was hinausging bzw. als Entwurf liegt.
 */
function beschreibung(mail: NeueMail, original: Mail | null): string {
  const zusaetzlich = empfaengerText(mail);
  if (!original) return `„${mail.betreff}“${zusaetzlich ? ` an ${zusaetzlich}` : ""}`;
  const bezug = `„${original.betreff}“`;
  if (mail.art === "weiterleiten") return `Weiterleitung von ${bezug} an ${zusaetzlich}`;
  const an = mail.art === "allen_antworten" ? `${original.von} und alle übrigen Empfänger` : original.von;
  return `Antwort auf ${bezug} an ${an}${zusaetzlich ? `, dazu ${zusaetzlich}` : ""}`;
}

/** Parameter, die entwurf_erstellen und mail_senden teilen */
const mailParameter = {
  an: { type: "array", items: { type: "string" }, description: "Empfänger (E-Mail-Adressen). Bei antworten/allen_antworten zusätzlich zu den ursprünglichen." },
  cc: { type: "array", items: { type: "string" }, description: "Kopie an" },
  bcc: { type: "array", items: { type: "string" }, description: "Blindkopie an" },
  betreff: { type: "string", description: "Betreff. Bei Antworten und Weiterleitungen leer lassen (AW:/WG: setzt Outlook)." },
  text: { type: "string", description: "Der Text der Mail. Zeilenumbrüche werden Absätze; Signatur und Zitat setzt Outlook selbst darunter." },
  format: { type: "string", enum: ["text", "html"], description: "html: text ist HTML. Standard: text" },
  anhaenge: { type: "array", items: { type: "string" }, description: "Dateien aus deinem Arbeitsordner, relativ dazu (z. B. eingaben/bericht.xlsx)" },
  wichtigkeit: { type: "string", enum: wichtigkeiten, description: "Standard: normal" },
  antwort_auf: { type: "string", description: "id einer Mail, auf die geantwortet bzw. die weitergeleitet wird" },
  art: { type: "string", enum: antwortArten, description: "Nur mit antwort_auf. Standard: antworten" },
};

export function erstelleMailWerkzeuge(holeKontext: HoleKontext): ToolDefinition[] {
  return [
    {
      name: "ordner_auflisten",
      beschreibung: "Listet die Mail-Ordner des Postfachs mit Anzahl ungelesen/gesamt. Die Pfade (z. B. Posteingang/Projekte) gelten als ordner in den anderen Tools.",
      nurLesend: true,
      parameter: { type: "object", properties: {} },
      ausfuehren: async () => {
        const k = await holeKontext();
        const ordner = await k.gegenstelle.ordner();
        if (ordner.length === 0) return "Keine Mail-Ordner gefunden.";
        return ordner.map((o) => `- ${o.pfad} (${o.ungelesen} ungelesen, ${o.gesamt} gesamt)`).join("\n");
      },
    },
    {
      name: "mails_suchen",
      beschreibung:
        "Sucht Mails in einem Ordner, neueste zuerst. Ohne Angaben: die neuesten im Posteingang. Liefert je Mail id, Datum, Absender, Betreff und den Anfang des Textes; " +
        "ganz lesen mit mail_lesen.",
      nurLesend: true,
      parameter: {
        type: "object",
        properties: {
          ordner: { type: "string", description: "Ordnerpfad wie bei ordner_auflisten, z. B. Posteingang, Gesendete Elemente, Posteingang/Projekte. Standard: Posteingang" },
          text: { type: "string", description: "Kommt in Betreff oder Text vor" },
          von: { type: "string", description: "Kommt in Name oder Adresse des Absenders vor" },
          nur_ungelesen: { type: "boolean" },
          seit: { type: "string", description: "Frühestes Datum, z. B. 2026-12-01 oder 2026-12-01T08:00 (Ortszeit)" },
          bis: { type: "string", description: "Spätestes Datum" },
          anzahl: { type: "integer", description: "Höchstens so viele (1–50). Standard: 20" },
        },
      },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const ordner = text(a.ordner);
        const mails = await k.gegenstelle.sucheMails({
          ordner,
          text: text(a.text),
          von: text(a.von),
          nurUngelesen: jaNein(a.nur_ungelesen) === true,
          seit: leseZeit(a.seit, "seit"),
          bis: leseBis(a.bis, "bis"),
          anzahl: zahl(a.anzahl, "anzahl", 1, 50, 20),
        });
        if (mails.length === 0) return `Keine passenden Mails in ${ordner || "Posteingang"}.`;
        return `${mails.length} Mail${mails.length === 1 ? "" : "s"} in ${ordner || "Posteingang"}, neueste zuerst:\n${mails.map(mailZeile).join("\n")}`;
      },
    },
    {
      name: "mail_lesen",
      beschreibung: "Liest eine Mail ganz: Kopf, Empfänger, Anhänge und Text (ohne Formatierung). Die Mail bleibt dabei ungelesen markiert.",
      nurLesend: true,
      parameter: { type: "object", properties: { id: { type: "string", description: "id aus mails_suchen" } }, required: ["id"] },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        return mailText(await k.gegenstelle.leseMail(pflicht(a.id, "die id")));
      },
    },
    {
      name: "anhang_speichern",
      beschreibung: "Speichert Anhänge einer Mail in deinen Arbeitsordner (outlook/anhaenge/), damit du sie lesen kannst. In Outlook ändert sich nichts.",
      nurLesend: true,
      parameter: {
        type: "object",
        properties: {
          id: { type: "string", description: "id der Mail" },
          anhang: { type: "string", description: "Nummer oder Dateiname aus mail_lesen. Leer = alle Anhänge" },
        },
        required: ["id"],
      },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const id = pflicht(a.id, "die id");
        const mail = await k.gegenstelle.leseMail(id);
        if (mail.anhangListe.length === 0) throw new ToolFehler("Die Mail hat keine Anhänge.");
        const wunsch = text(a.anhang);
        const auswahl = wunsch
          ? mail.anhangListe.filter((x) => String(x.nr) === wunsch || x.name.toLowerCase() === wunsch.toLowerCase())
          : mail.anhangListe;
        if (auswahl.length === 0) throw new ToolFehler(`Einen Anhang „${wunsch}“ hat die Mail nicht. Vorhanden: ${mail.anhangListe.map((x) => `${x.nr}. ${x.name}`).join(", ")}.`);
        const zeilen: string[] = [];
        for (const anhang of auswahl) {
          const ziel = anhangZiel(k, anhang.name);
          await k.gegenstelle.speichereAnhang(id, anhang.nr, ziel);
          zeilen.push(`- ${anzeigePfad(k, ziel)} (${groesse(fs.existsSync(ziel) ? fs.statSync(ziel).size : anhang.groesse)})`);
        }
        return `Gespeichert in deinem Arbeitsordner:\n${zeilen.join("\n")}`;
      },
    },
    {
      name: "entwurf_erstellen",
      beschreibung:
        "Legt eine Mail als Entwurf in Outlook ab (Ordner Entwürfe), ohne sie zu senden – auch als Antwort oder Weiterleitung (antwort_auf, art). " +
        "Der Nutzer kann sie in Outlook prüfen, ändern und selbst senden.",
      nurLesend: false,
      parameter: { type: "object", properties: mailParameter },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const mail = neueMail(k, a, false);
        const original = mail.antwortAuf ? await k.gegenstelle.leseMail(mail.antwortAuf) : null;
        const id = await k.gegenstelle.erstelleMail(mail, false);
        return `Entwurf abgelegt (Outlook, Ordner „Entwürfe“): ${beschreibung(mail, original)}. Gesendet ist noch nichts.\nid: ${id}`;
      },
    },
    {
      name: "mail_senden",
      beschreibung:
        "Sendet eine Mail sofort – neu, als Antwort, Allen antworten oder Weiterleitung (antwort_auf, art). Bei Antworten setzt Outlook Empfänger, AW: und das Zitat selbst; " +
        "dein Text kommt darüber. Empfänger als E-Mail-Adresse; unbekannte Namen klärt person_finden.",
      nurLesend: false,
      parameter: { type: "object", properties: mailParameter },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const mail = neueMail(k, a, true);
        // Vorher lesen: prüft die id, bevor etwas hinausgeht, und nennt die Empfänger, die Outlook selbst setzt
        const original = mail.antwortAuf ? await k.gegenstelle.leseMail(mail.antwortAuf) : null;
        await k.gegenstelle.erstelleMail(mail, true);
        const anhaenge = mail.anhaenge.length ? ` Mit ${mail.anhaenge.length === 1 ? "1 Anhang" : `${mail.anhaenge.length} Anhängen`}.` : "";
        return `Gesendet: ${beschreibung(mail, original)}.${anhaenge}`;
      },
    },
    {
      name: "mail_verschieben",
      beschreibung: "Verschiebt eine Mail in einen anderen Ordner. Danach hat sie eine neue id (steht im Ergebnis).",
      nurLesend: false,
      parameter: {
        type: "object",
        properties: { id: { type: "string" }, ordner: { type: "string", description: "Zielordner, Pfad wie bei ordner_auflisten" } },
        required: ["id", "ordner"],
      },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const ordner = pflicht(a.ordner, "den Zielordner (ordner)");
        const neu = await k.gegenstelle.verschiebeMail(pflicht(a.id, "die id"), ordner);
        return `Nach ${ordner} verschoben. Neue id: ${neu}`;
      },
    },
    {
      name: "mail_markieren",
      beschreibung: "Markiert eine Mail als gelesen/ungelesen, setzt oder entfernt die Kennzeichnung (Fähnchen) oder setzt Kategorien.",
      nurLesend: false,
      parameter: {
        type: "object",
        properties: {
          id: { type: "string" },
          gelesen: { type: "boolean" },
          kennzeichnung: { type: "string", enum: ["setzen", "erledigt", "entfernen"] },
          kategorien: { type: "array", items: { type: "string" }, description: "Ersetzt die Kategorien; [] entfernt alle" },
        },
        required: ["id"],
      },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const markierung = {
          gelesen: jaNein(a.gelesen),
          kennzeichnung: wahl(a.kennzeichnung, ["setzen", "erledigt", "entfernen"] as const, "kennzeichnung"),
          kategorien: listeOderNull(a.kategorien),
        };
        if (markierung.gelesen === null && markierung.kennzeichnung === null && markierung.kategorien === null) {
          throw new ToolFehler("Bitte angeben, was sich ändern soll: gelesen, kennzeichnung oder kategorien.");
        }
        await k.gegenstelle.markiereMail(pflicht(a.id, "die id"), markierung);
        const was = [
          markierung.gelesen === null ? "" : markierung.gelesen ? "als gelesen markiert" : "als ungelesen markiert",
          markierung.kennzeichnung ? `Kennzeichnung ${markierung.kennzeichnung === "setzen" ? "gesetzt" : markierung.kennzeichnung === "erledigt" ? "erledigt" : "entfernt"}` : "",
          markierung.kategorien === null ? "" : markierung.kategorien.length ? `Kategorien: ${markierung.kategorien.join(", ")}` : "Kategorien entfernt",
        ].filter(Boolean);
        return `Erledigt: ${was.join(", ")}.`;
      },
    },
    {
      name: "mail_loeschen",
      beschreibung: "Löscht eine Mail (auch einen Entwurf): Sie kommt in den Ordner Gelöschte Elemente und lässt sich dort wiederherstellen.",
      nurLesend: false,
      parameter: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        await k.gegenstelle.loescheMail(pflicht(a.id, "die id"));
        return "In „Gelöschte Elemente“ verschoben.";
      },
    },
    {
      name: "ordner_anlegen",
      beschreibung: "Legt einen Mail-Ordner an, z. B. Posteingang/Projekte/Neu (der übergeordnete Ordner muss es schon geben).",
      nurLesend: false,
      parameter: { type: "object", properties: { pfad: { type: "string" } }, required: ["pfad"] },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const pfad = pflicht(a.pfad, "den pfad");
        await k.gegenstelle.legeOrdnerAn(pfad);
        return `Ordner ${pfad} angelegt.`;
      },
    },
    {
      name: "person_finden",
      beschreibung: "Sucht eine Person im Adressbuch der Firma und in den eigenen Kontakten: Name, E-Mail-Adresse, Abteilung, Telefon.",
      nurLesend: true,
      parameter: { type: "object", properties: { name: { type: "string", description: "Name, Teil des Namens oder Adresse" } }, required: ["name"] },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const name = pflicht(a.name, "den name");
        const personen = await k.gegenstelle.findePerson(name);
        if (personen.length === 0) return `Niemanden zu „${name}“ gefunden.`;
        const zeilen = personen.map((p) => {
          const mehr = [p.position, p.abteilung, p.telefon ? `Tel. ${p.telefon}` : "", p.quelle].filter(Boolean).join(", ");
          return `- ${p.name} <${p.email}>${mehr ? ` (${mehr})` : ""}`;
        });
        const unsicher = personen.some((p) => !p.genau) ? "\nKein eindeutiger Treffer – das ist der ähnlichste Eintrag im Adressbuch. Im Zweifel beim Nutzer nachfragen." : "";
        return zeilen.join("\n") + unsicher;
      },
    },
  ];
}
