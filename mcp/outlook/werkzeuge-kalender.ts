// Tools für den Kalender: lesen, eigene Termine pflegen, Besprechungen senden, Einladungen beantworten,
// freie Zeiten finden. Was andere erreicht (Einladung, Aktualisierung, Absage), steht im Tool-Namen bzw. in
// der Beschreibung – so lässt es sich per Regel auf „Freigabe nötig“ stellen.
import { ToolFehler, type ToolDefinition } from "../gemeinsam/mini-server.ts";
import { jaNein, liste, listeOderNull, pflicht, text, wahl, zahl, type OutlookKontext } from "./eingaben.ts";
import { findeFreieZeiten } from "./freie-zeiten.ts";
import type { AnzeigenAls, EinladungsAntwort, NeuerTermin, Termin } from "./gegenstelle.ts";
import { alsDatum, anzeige, heuteSatz, jetzt, leseBis, leseZeit, plusMinuten, plusTage, tagesbeginn, uhrzeit } from "./zeit.ts";

type HoleKontext = () => Promise<OutlookKontext>;

const anzeigenAlsWerte = ["frei", "mit_vorbehalt", "gebucht", "abwesend", "woanders"] as const;
const antworten = ["annehmen", "mit_vorbehalt", "ablehnen"] as const;
const antwortText: Record<EinladungsAntwort, string> = { annehmen: "angenommen", mit_vorbehalt: "mit Vorbehalt angenommen", ablehnen: "abgelehnt" };

function zeitText(t: { start: string; ende: string; ganztaegig: boolean }): string {
  if (t.ganztaegig) {
    const letzterTag = plusTage(t.ende, -1);
    return letzterTag.slice(0, 10) === t.start.slice(0, 10) ? "ganztägig" : `ganztägig bis ${anzeige(letzterTag, false)}`;
  }
  return t.ende.slice(0, 10) === t.start.slice(0, 10) ? `${uhrzeit(t.start)}–${uhrzeit(t.ende)}` : `${uhrzeit(t.start)} bis ${anzeige(t.ende)}`;
}

function besprechungText(t: Termin): string {
  if (t.ichBinOrganisator) return `eigene Besprechung, ${t.teilnehmer.length + t.optional.length} Teilnehmer`;
  if (t.besprechung) return `Besprechung von ${t.organisator}, meine Antwort: ${t.antwort || "offen"}`;
  return "";
}

function terminZeile(t: Termin): string {
  const merkmale = [
    t.ort,
    besprechungText(t),
    t.anzeigenAls !== "gebucht" ? `angezeigt als ${t.anzeigenAls}` : "",
    t.serie ? "Serie" : "",
    t.kategorien.length ? `Kategorien ${t.kategorien.join(", ")}` : "",
  ].filter(Boolean);
  return `- ${zeitText(t)} ${t.betreff || "(kein Betreff)"}${merkmale.length ? ` (${merkmale.join("; ")})` : ""}\n  id: ${t.id}`;
}

function terminText(t: Termin): string {
  const zeilen = [
    `Betreff: ${t.betreff || "(kein Betreff)"}`,
    `Wann: ${anzeige(t.start, false)}, ${zeitText(t)}`,
    t.ort ? `Ort: ${t.ort}` : "",
    t.besprechung ? `Organisator: ${t.organisator}${t.ichBinOrganisator ? " (ich)" : ""}` : "",
    t.teilnehmer.length ? `Teilnehmer: ${t.teilnehmer.join("; ")}` : "",
    t.optional.length ? `Optional: ${t.optional.join("; ")}` : "",
    t.besprechung && !t.ichBinOrganisator ? `Meine Antwort: ${t.antwort || "offen"}` : "",
    `Anzeigen als: ${t.anzeigenAls}`,
    t.erinnerungMinuten !== null ? `Erinnerung: ${t.erinnerungMinuten} Minuten vorher` : "Erinnerung: keine",
    t.serie ? "Teil einer Serie (diese id meint nur diesen einen Termin)" : "",
    t.kategorien.length ? `Kategorien: ${t.kategorien.join(", ")}` : "",
    `id: ${t.id}`,
  ].filter(Boolean);
  return `${zeilen.join("\n")}\n\n${t.text?.trim() || "(kein Text)"}`;
}

/** Beginn und Ende eines neuen Termins aus start, ende, dauer_minuten, ganztaegig */
function zeitraum(a: Record<string, any>): { start: string; ende: string; ganztaegig: boolean } {
  const ganztaegig = jaNein(a.ganztaegig) === true;
  const start = leseZeit(a.start, "start");
  if (!start) throw new ToolFehler("Bitte start angeben, z. B. 2026-12-14T10:00.");
  if (ganztaegig) {
    // Bei ganztägigen Terminen ist ende der letzte Tag (einschließlich); Outlook will den Tag danach, 00:00
    const ende = leseZeit(a.ende, "ende");
    return { start: tagesbeginn(start), ende: plusTage(tagesbeginn(ende ?? start), 1), ganztaegig };
  }
  const ende = leseZeit(a.ende, "ende") ?? plusMinuten(start, zahl(a.dauer_minuten, "dauer_minuten", 5, 14 * 24 * 60, 30));
  if (ende <= start) throw new ToolFehler("ende muss nach start liegen.");
  return { start, ende, ganztaegig };
}

function neuerTermin(a: Record<string, any>, teilnehmer: string[], optional: string[]): NeuerTermin {
  return {
    betreff: pflicht(a.betreff, "den betreff"),
    ...zeitraum(a),
    ort: text(a.ort),
    text: String(a.text ?? ""),
    erinnerungMinuten: zahl(a.erinnerung_minuten, "erinnerung_minuten", -1, 14 * 24 * 60, null),
    anzeigenAls: wahl(a.anzeigen_als, anzeigenAlsWerte, "anzeigen_als"),
    kategorien: liste(a.kategorien),
    teilnehmer,
    optional,
  };
}

const zeitBeschreibung = "Ortszeit, z. B. 2026-12-14T10:00";

const terminParameter = {
  betreff: { type: "string" },
  start: { type: "string", description: `Beginn, ${zeitBeschreibung}. Ganztägig: nur das Datum` },
  ende: { type: "string", description: "Ende. Ganztägig: letzter Tag (einschließlich). Ohne ende gilt dauer_minuten" },
  dauer_minuten: { type: "integer", description: "Statt ende. Standard: 30" },
  ort: { type: "string" },
  text: { type: "string", description: "Beschreibung im Termin" },
  erinnerung_minuten: { type: "integer", description: "Erinnerung so viele Minuten vorher; -1 = keine. Leer = Standard von Outlook" },
  kategorien: { type: "array", items: { type: "string" } },
};

export function erstelleKalenderWerkzeuge(holeKontext: HoleKontext): ToolDefinition[] {
  return [
    {
      name: "termine_lesen",
      beschreibung: "Listet Termine des eigenen Kalenders in einem Zeitraum, nach Tagen, Serien aufgelöst. Ohne Angaben: heute und die nächsten 7 Tage.",
      nurLesend: true,
      parameter: {
        type: "object",
        properties: {
          von: { type: "string", description: `${zeitBeschreibung}. Standard: heute 00:00` },
          bis: { type: "string", description: "Nur ein Datum = bis zum Ende dieses Tages. Standard: 7 Tage nach von" },
          text: { type: "string", description: "Nur Termine, in deren Betreff, Ort oder Organisator das vorkommt" },
        },
      },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const von = leseZeit(a.von, "von") ?? tagesbeginn(jetzt());
        const bis = leseBis(a.bis, "bis") ?? plusTage(von, 7);
        if (bis <= von) throw new ToolFehler("bis muss nach von liegen.");
        if (alsDatum(bis).getTime() - alsDatum(von).getTime() > 93 * 24 * 3600_000) throw new ToolFehler("Bitte höchstens drei Monate auf einmal.");
        const suche = text(a.text).toLowerCase();
        const termine = (await k.gegenstelle.termine(von, bis)).filter(
          (t) => !suche || [t.betreff, t.ort, t.organisator].some((feld) => feld.toLowerCase().includes(suche)),
        );
        const kopf = `${heuteSatz()}\nTermine ${anzeige(von)} bis ${anzeige(bis)}:`;
        if (termine.length === 0) return `${kopf}\nKeine.`;
        const zeilen: string[] = [];
        let tag = "";
        for (const t of termine.slice(0, 300)) {
          const diesTag = anzeige(t.start, false);
          if (diesTag !== tag) zeilen.push(`\n${diesTag}:`);
          tag = diesTag;
          zeilen.push(terminZeile(t));
        }
        if (termine.length > 300) zeilen.push(`\n… und ${termine.length - 300} weitere. Den Zeitraum kleiner wählen.`);
        return kopf + zeilen.join("\n");
      },
    },
    {
      name: "termin_lesen",
      beschreibung: "Liest einen Termin ganz: Zeit, Ort, Organisator, Teilnehmer, meine Antwort und den Text (z. B. Einwahl-Link).",
      nurLesend: true,
      parameter: { type: "object", properties: { id: { type: "string", description: "id aus termine_lesen" } }, required: ["id"] },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        return terminText(await k.gegenstelle.leseTermin(pflicht(a.id, "die id")));
      },
    },
    {
      name: "termin_anlegen",
      beschreibung: "Trägt einen Termin in den eigenen Kalender ein – ohne Teilnehmer, es geht nichts hinaus. Für Besprechungen mit anderen: besprechung_senden.",
      nurLesend: false,
      parameter: {
        type: "object",
        properties: {
          ...terminParameter,
          ganztaegig: { type: "boolean" },
          anzeigen_als: { type: "string", enum: anzeigenAlsWerte, description: "Standard: gebucht" },
        },
        required: ["betreff", "start"],
      },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const termin = neuerTermin(a, [], []);
        const id = await k.gegenstelle.legeTerminAn(termin);
        return `Eingetragen: ${termin.betreff}, ${anzeige(termin.start, false)}, ${zeitText(termin)}.\nid: ${id}`;
      },
    },
    {
      name: "besprechung_senden",
      beschreibung:
        "Legt eine Besprechung im eigenen Kalender an und sendet die Einladung sofort an die Teilnehmer. Vorher passende Zeiten mit freie_zeiten_finden suchen. " +
        "Teilnehmer als E-Mail-Adressen; unbekannte Namen klärt person_finden.",
      nurLesend: false,
      parameter: {
        type: "object",
        properties: {
          ...terminParameter,
          teilnehmer: { type: "array", items: { type: "string" }, description: "Erforderliche Teilnehmer" },
          optionale_teilnehmer: { type: "array", items: { type: "string" } },
        },
        required: ["betreff", "start", "teilnehmer"],
      },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const teilnehmer = liste(a.teilnehmer);
        if (teilnehmer.length === 0) throw new ToolFehler("Bitte teilnehmer angeben. Ohne Teilnehmer: termin_anlegen.");
        const termin = neuerTermin({ ...a, ganztaegig: false }, teilnehmer, liste(a.optionale_teilnehmer));
        const id = await k.gegenstelle.legeTerminAn(termin);
        return (
          `Einladung gesendet an ${[...termin.teilnehmer, ...termin.optional.map((o) => `${o} (optional)`)].join(", ")}: ` +
          `${termin.betreff}, ${anzeige(termin.start, false)}, ${zeitText(termin)}.\nid: ${id}`
        );
      },
    },
    {
      name: "termin_aendern",
      beschreibung:
        "Ändert einen Termin. Nur Angegebenes ändert sich; neuer start ohne ende behält die Dauer. Bei einer eigenen Besprechung mit Teilnehmern bekommen diese " +
        "sofort eine Aktualisierung. Besprechungen anderer: nur erinnerung_minuten, anzeigen_als, kategorien.",
      nurLesend: false,
      parameter: {
        type: "object",
        properties: {
          id: { type: "string" },
          betreff: { type: "string" },
          start: { type: "string", description: zeitBeschreibung },
          ende: { type: "string", description: zeitBeschreibung },
          ort: { type: "string" },
          text: { type: "string", description: "Ersetzt den Text des Termins" },
          erinnerung_minuten: terminParameter.erinnerung_minuten,
          anzeigen_als: { type: "string", enum: anzeigenAlsWerte },
          kategorien: { type: "array", items: { type: "string" }, description: "Ersetzt die Kategorien; [] entfernt alle" },
        },
        required: ["id"],
      },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const id = pflicht(a.id, "die id");
        const start = leseZeit(a.start, "start");
        const ende = leseZeit(a.ende, "ende");
        if (ende && ende <= (start ?? (await k.gegenstelle.leseTermin(id)).start)) throw new ToolFehler("ende muss nach start liegen.");
        const aenderung = {
          betreff: a.betreff === undefined || a.betreff === null ? null : text(a.betreff),
          start,
          ende,
          ort: a.ort === undefined || a.ort === null ? null : text(a.ort),
          text: a.text === undefined || a.text === null ? null : String(a.text),
          erinnerungMinuten: zahl(a.erinnerung_minuten, "erinnerung_minuten", -1, 14 * 24 * 60, null),
          anzeigenAls: wahl(a.anzeigen_als, anzeigenAlsWerte, "anzeigen_als") as AnzeigenAls | null,
          kategorien: listeOderNull(a.kategorien),
        };
        if (Object.values(aenderung).every((wert) => wert === null)) throw new ToolFehler("Bitte angeben, was sich ändern soll.");
        const gesendet = await k.gegenstelle.aendereTermin(id, aenderung);
        const neu = await k.gegenstelle.leseTermin(id.includes("|") && start ? `${id.split("|")[0]}|${start}` : id).catch(() => null);
        const stand = neu ? ` Jetzt: ${neu.betreff}, ${anzeige(neu.start, false)}, ${zeitText(neu)}.` : "";
        return `Geändert.${stand}${gesendet ? " Die Teilnehmer haben eine Aktualisierung bekommen." : ""}`;
      },
    },
    {
      name: "termin_loeschen",
      beschreibung:
        "Löscht einen Termin (bei Serien nur diesen einen). Eigene Besprechung: Die Teilnehmer bekommen sofort eine Absage. Besprechungen anderer absagen: einladung_beantworten.",
      nurLesend: false,
      parameter: {
        type: "object",
        properties: { id: { type: "string" }, absage_text: { type: "string", description: "Nur bei eigener Besprechung: Text für die Absage" } },
        required: ["id"],
      },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const gesendet = await k.gegenstelle.loescheTermin(pflicht(a.id, "die id"), text(a.absage_text));
        return gesendet ? "Besprechung abgesagt – die Teilnehmer haben die Absage bekommen – und aus dem Kalender gelöscht." : "Termin gelöscht.";
      },
    },
    {
      name: "einladung_beantworten",
      beschreibung: "Nimmt eine Einladung an, mit Vorbehalt an oder lehnt sie ab. Die Antwort geht sofort an den Organisator. id: die Einladungs-Mail oder der Termin.",
      nurLesend: false,
      parameter: {
        type: "object",
        properties: {
          id: { type: "string" },
          antwort: { type: "string", enum: antworten },
          text: { type: "string", description: "Optional: Text an den Organisator" },
        },
        required: ["id", "antwort"],
      },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const antwort = wahl(a.antwort, antworten, "antwort");
        if (!antwort) throw new ToolFehler(`Bitte antwort angeben: ${antworten.join(", ")}.`);
        const betreff = await k.gegenstelle.beantworteEinladung(pflicht(a.id, "die id"), antwort, text(a.text));
        return `„${betreff}“ ${antwortText[antwort]} – die Antwort ist an den Organisator gegangen.`;
      },
    },
    {
      name: "freie_zeiten_finden",
      beschreibung:
        "Findet Zeiten, in denen ich und die angegebenen Personen gleichzeitig frei sind (Frei/Gebucht aus Outlook), innerhalb der Arbeitszeit. " +
        "Ohne personen: nur der eigene Kalender.",
      nurLesend: true,
      parameter: {
        type: "object",
        properties: {
          personen: { type: "array", items: { type: "string" }, description: "E-Mail-Adressen der anderen" },
          dauer_minuten: { type: "integer", description: "Mindestens so lang frei. Standard: 30" },
          von: { type: "string", description: "Frühestens ab. Standard: jetzt" },
          bis: { type: "string", description: "Spätestens bis. Standard: 5 Tage nach von" },
          tagesbeginn: { type: "string", description: "Standard: 08:00" },
          tagesende: { type: "string", description: "Standard: 17:00" },
          nur_werktage: { type: "boolean", description: "Standard: true (Mo–Fr)" },
          anzahl: { type: "integer", description: "Höchstens so viele Zeiträume (1–30). Standard: 10" },
        },
      },
      ausfuehren: async (a) => {
        const k = await holeKontext();
        const von = leseZeit(a.von, "von") ?? jetzt();
        const bis = leseBis(a.bis, "bis") ?? plusTage(tagesbeginn(von), 6);
        if (bis <= von) throw new ToolFehler("bis muss nach von liegen.");
        if (alsDatum(bis).getTime() - alsDatum(von).getTime() > 28 * 24 * 3600_000) throw new ToolFehler("Bitte höchstens 4 Wochen auf einmal.");
        const uhr = (wert: unknown, feld: string, standard: string) => {
          const inhalt = text(wert) || standard;
          if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(inhalt)) throw new ToolFehler(`${feld}: bitte als Uhrzeit wie 08:00.`);
          return inhalt.padStart(5, "0");
        };
        const tagesbeginnUhr = uhr(a.tagesbeginn, "tagesbeginn", "08:00");
        const tagesendeUhr = uhr(a.tagesende, "tagesende", "17:00");
        if (tagesendeUhr <= tagesbeginnUhr) throw new ToolFehler("tagesende muss nach tagesbeginn liegen.");
        const dauer = zahl(a.dauer_minuten, "dauer_minuten", 15, 600, 30);
        const personen = liste(a.personen);

        const eigene = (await k.gegenstelle.termine(von, bis)).filter((t) => t.anzeigenAls !== "frei" && t.anzeigenAls !== "woanders");
        const andere = personen.length ? await k.gegenstelle.belegung(personen, von) : [];
        const zeiten = findeFreieZeiten({
          von,
          bis,
          dauerMinuten: dauer,
          tagesbeginn: tagesbeginnUhr,
          tagesende: tagesendeUhr,
          nurWerktage: jaNein(a.nur_werktage) !== false,
          eigeneBelegt: eigene,
          andere,
          anzahl: zahl(a.anzahl, "anzahl", 1, 30, 10),
        });

        const fuer = ["ich", ...andere.filter((b) => b.zeichen !== null).map((b) => b.person)].join(", ");
        const unbekannt = andere.filter((b) => b.zeichen === null).map((b) => `${b.person} (${b.fehler ?? "unbekannt"})`);
        const zeilen = [
          heuteSatz(),
          `Frei für ${fuer}, mindestens ${dauer} Minuten, ${tagesbeginnUhr}–${tagesendeUhr} Uhr, ${anzeige(von)} bis ${anzeige(bis)}:`,
          ...(zeiten.length
            ? zeiten.map((z) => `- ${anzeige(z.start, false)} ${uhrzeit(z.start)}–${uhrzeit(z.ende)}`)
            : ["Keine gemeinsame freie Zeit gefunden. Zeitraum vergrößern oder dauer_minuten verkleinern."]),
          unbekannt.length ? `Ohne Frei/Gebucht (nicht berücksichtigt): ${unbekannt.join(", ")}. Adresse mit person_finden prüfen.` : "",
        ];
        return zeilen.filter(Boolean).join("\n");
      },
    },
  ];
}
