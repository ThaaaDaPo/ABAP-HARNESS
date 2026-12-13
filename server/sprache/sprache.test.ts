// Prüft den Voice Agent ohne echte Modelle: Sätze aus dem Strom, vorlesbarer Text, WAV, Vorschlag
// für ein schnelles Modell und den Ablauf eines Gesprächs mit Unterbrechen. npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ereignis, ModellInfo, SprachEreignis } from "../../gemeinsam/typen.ts";
import { aendereAgent, holeAgent } from "../datenbank/agenten.ts";
import { ChatAuftraege } from "../beauftragung/chat-auftraege.ts";
import { ablaufDesChats } from "../ablauf/chat-ablauf.ts";
import { ChatDienst } from "../chat/chat-dienst.ts";
import { SimulationsLaufzeit } from "../laufzeit/simulation/simulation.ts";
import type { AgentenSitzung } from "../laufzeit/laufzeit.ts";
import { aufbauen, warteBis } from "../testhilfe.ts";
import { legeNeuenAn, loesche } from "../agenten/agenten-dienst.ts";
import { holeAufgabe } from "../datenbank/aufgaben.ts";
import { Gespraech } from "./gespraech.ts";
import { SprachDienst } from "./sprach-dienst.ts";
import { fuerSprache, SatzSammler } from "./saetze.ts";
import { richteSprachAgentenEin, schnellesModell, sprachAgentId } from "./sprach-agent.ts";
import { alsWav } from "./wav.ts";
import { erstelleSprachWerkzeuge, sprachAuftragsWerkzeug } from "./sprach-werkzeuge.ts";
import { holeEreignisse } from "../datenbank/ereignisse.ts";

test("Sätze kommen heraus, sobald sie fertig sind – Abkürzungen und Zahlen beenden keinen Satz", () => {
  const sammler = new SatzSammler();
  assert.deepEqual(sammler.nimm("Hallo Da"), []);
  assert.deepEqual(sammler.nimm("vid! Das geht z. B. am 3. Mai"), ["Hallo David!"]);
  assert.deepEqual(sammler.nimm(" um ca. acht Uhr. Pass"), ["Das geht z. B. am 3. Mai um ca. acht Uhr."]);
  assert.deepEqual(sammler.nimm("t das?"), []);
  assert.equal(sammler.rest(), "Passt das?");
  assert.equal(sammler.rest(), "");
  // Jahreszahl am Satzende: Ob der Satz endet, zeigt erst das nächste Wort.
  assert.deepEqual(sammler.nimm("Das war 2023. "), []);
  assert.deepEqual(sammler.nimm("Danach kam mehr. "), ["Das war 2023.", "Danach kam mehr."]);
  assert.deepEqual(sammler.nimm("Satz 0. "), []);
  assert.deepEqual(sammler.nimm("Satz 1"), ["Satz 0."]);
});

test("Lange Sätze ohne Punkt werden am Komma geteilt, damit das Sprechen früh beginnt", () => {
  const sammler = new SatzSammler();
  const lang = "Das ist ein ziemlich langer Satz, der immer weiter geht, ".repeat(4);
  const saetze = sammler.nimm(lang);
  assert.ok(saetze.length >= 1);
  assert.ok(saetze[0].endsWith(","));
});

test("Markdown wird vorlesbar: keine Sternchen, Listen, Links oder Code", () => {
  assert.equal(fuerSprache("**Wichtig:** Das ist `lokal`."), "Wichtig: Das ist lokal.");
  assert.equal(fuerSprache("- erstens\n- zweitens"), "erstens zweitens");
  assert.equal(fuerSprache("Siehe [Doku](https://example.org) 🚀"), "Siehe Doku");
  assert.equal(fuerSprache("Code:\n```abap\nWRITE 'x'.\n```\nFertig."), "Code: Fertig.");
});

test("WAV: richtiger Kopf und Länge", () => {
  const wav = alsWav(new Float32Array([0, 0.5, -1, 2]), 22050);
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt32LE(24), 22050);
  assert.equal(wav.length, 44 + 8);
  assert.equal(wav.readInt16LE(44 + 6), 32767, "zu laut wird begrenzt");
});

const modell = (id: string, multiplikator: number, denkStufen: string[] = []): ModellInfo => ({
  id,
  name: id,
  denkStufen,
  standardDenkStufe: null,
  kontextStandard: 128000,
  langerKontext: false,
  kontextLang: null,
  multiplikator,
  preise: null,
  preiseLang: null,
});

test("Schnelles Modell: kleines, günstiges Modell mit niedrigstem Thinking Effort", () => {
  const wahl = schnellesModell([modell("gpt-5", 1), modell("gpt-5-mini", 0.33, ["low", "medium"]), modell("gemini-flash", 0.5)]);
  assert.deepEqual(wahl, { modell: "gpt-5-mini", denkaufwand: "low", kontext: "standard" });
  assert.equal(schnellesModell([modell("gpt-5", 1)]), null, "kein kleines Modell: automatisch bleibt");
});

test("Der Sprachassistent wird mitgeliefert und lässt sich nicht löschen", () => {
  const { db } = aufbauen();
  richteSprachAgentenEin(db);
  const agent = holeAgent(db, sprachAgentId);
  assert.equal(agent?.name, "Sprachassistent");
  assert.deepEqual(agent?.mcpServer, [], "ohne Tools");
  assert.throws(() => loesche(db, sprachAgentId), /nicht löschen/);
});

/**
 * Gespräch mit Platzhaltern: Die „Erkennung“ liest den Text aus einer Liste (Audio[0] = Index),
 * die Sitzung streamt die Antwort Wort für Wort und lässt sich abbrechen.
 */
function gespraechMitPlatzhaltern(antworten: Record<string, string>, wortPauseMs = 5) {
  const ereignisse: SprachEreignis[] = [];
  const gesendet: string[] = [];
  const verbrauch: number[] = [];
  const texte = ["", "Wie spät ist es?", "Halt, was anderes."];
  let empfaenger: (ereignis: Ereignis) => void = () => {};
  let abgebrochen = false;
  const sitzung: AgentenSitzung = {
    id: "s1",
    async sende(text) {
      gesendet.push(text);
      abgebrochen = false;
      for (const wort of (antworten[text] ?? "Okay.").split(/(?<= )/)) {
        if (abgebrochen) return;
        empfaenger({ art: "agent_schreibt", textTeil: wort });
        await new Promise((weiter) => setTimeout(weiter, wortPauseMs));
      }
      empfaenger({ art: "verbrauch", modell: "m", eingabeTokens: 1, ausgabeTokens: 1, cacheTokens: 0, nanoAiu: 1, kostenfaktor: 1 });
    },
    async abbrechen() {
      abgebrochen = true;
    },
    async trennen() {},
  };
  const gespraech = new Gespraech("g1", {
    erkenner: { erkenne: async (samples) => texte[samples[0]] },
    sprecher: { sprich: async () => ({ samples: new Float32Array(10), sampleRate: 22050 }) },
    sprachende: {
      nimm: (samples) => (samples[0] > 0 ? [samples] : []),
      hoertSprache: () => false,
      zuruecksetzen: () => {},
    },
    sitzung: async (neuerEmpfaenger) => {
      empfaenger = neuerEmpfaenger;
      return sitzung;
    },
    melde: (ereignis) => ereignisse.push(ereignis),
    verbrauch: (_ereignis, runde) => verbrauch.push(runde),
  });
  return { gespraech, ereignisse, gesendet, verbrauch };
}

const vonArt = <A extends SprachEreignis["art"]>(liste: SprachEreignis[], art: A) =>
  liste.filter((e): e is Extract<SprachEreignis, { art: A }> => e.art === art);

test("Gespräch: Äußerung → erkannt → Antwort in Sätzen als Audio → fertig, mit Messwerten", async () => {
  const { gespraech, ereignisse, gesendet, verbrauch } = gespraechMitPlatzhaltern({ "Wie spät ist es?": "Es ist acht Uhr. Noch etwas?" });
  gespraech.nimmAudio(new Float32Array([1]));
  await warteBis(() => vonArt(ereignisse, "antwort_fertig").length === 1);

  assert.deepEqual(gesendet, ["Wie spät ist es?"]);
  assert.equal(vonArt(ereignisse, "erkannt")[0].text, "Wie spät ist es?");
  assert.deepEqual(vonArt(ereignisse, "audio").map((a) => a.text), ["Es ist acht Uhr.", "Noch etwas?"]);
  assert.equal(vonArt(ereignisse, "antwort_fertig")[0].text, "Es ist acht Uhr. Noch etwas?");
  assert.deepEqual(verbrauch, [1]);
  const zeiten = vonArt(ereignisse, "zeiten")[0];
  assert.ok(zeiten.ersterTextMs !== null && zeiten.ersterTonMs !== null);
  await warteBis(() => ereignisse.at(-1)?.art === "zustand");
  assert.deepEqual(ereignisse.at(-1), { art: "zustand", zustand: "hoert" });
});

test("Gespräch: Stille ergibt keine Runde, Geräusch ohne Text wird übergangen", async () => {
  const { gespraech, ereignisse, gesendet } = gespraechMitPlatzhaltern({});
  gespraech.nimmAudio(new Float32Array([0]));
  assert.equal(ereignisse.length, 0);
  // Index 0 als Äußerung ist nicht möglich (0 = Stille); leerer Text kommt über die Erkennung
  gespraech.nimmText("   ");
  await warteBis(() => vonArt(ereignisse, "erkannt").length === 1);
  assert.deepEqual(gesendet, [], "leerer Text geht nicht an den Agenten");
});

test("Gespräch: Neue Äußerung unterbricht die laufende Antwort – deren Rest wird verworfen", async () => {
  const lang = Array.from({ length: 40 }, (_, i) => `Satz ${i}.`).join(" ");
  const { gespraech, ereignisse, gesendet } = gespraechMitPlatzhaltern({ "Wie spät ist es?": lang, "Halt, was anderes.": "Gern." }, 10);
  gespraech.nimmAudio(new Float32Array([1]));
  await warteBis(() => vonArt(ereignisse, "audio").length >= 1);
  gespraech.nimmAudio(new Float32Array([2]));
  await warteBis(() => vonArt(ereignisse, "antwort_fertig").length === 1);

  assert.deepEqual(gesendet, ["Wie spät ist es?", "Halt, was anderes."]);
  assert.deepEqual(vonArt(ereignisse, "unterbrochen").map((e) => e.runde), [1]);
  const fertig = vonArt(ereignisse, "antwort_fertig");
  assert.deepEqual(fertig.map((e) => [e.runde, e.text]), [[3, "Gern."]], "nur die neue Runde wird fertig");
  const nachUnterbrechung = ereignisse.slice(ereignisse.findIndex((e) => e.art === "unterbrochen"));
  assert.ok(!vonArt(nachUnterbrechung, "audio").some((a) => a.runde === 1), "kein Audio der alten Runde mehr");
});

test("Gespräch: Pause und weitersprechen, bevor er antwortet – beides geht zusammen an das Modell, nichts verloren", async () => {
  // Die erste Antwort braucht eine Weile; David spricht weiter, bevor ein Wort kommt
  const { gespraech, ereignisse, gesendet } = gespraechMitPlatzhaltern({ "Wie spät ist es? Halt, was anderes.": "Gern." });
  let erstesWort = true;
  const sitzung = gespraech as unknown as { umgebung: { sitzung: (e: (x: Ereignis) => void) => Promise<AgentenSitzung> } };
  const original = sitzung.umgebung.sitzung;
  sitzung.umgebung.sitzung = async (empfaenger) => {
    const s = await original(empfaenger);
    return {
      ...s,
      async sende(text) {
        // Erste Runde: das Modell braucht lange, bevor es etwas schreibt
        if (erstesWort) {
          erstesWort = false;
          gesendet.push(text);
          await new Promise((weiter) => setTimeout(weiter, 50));
          return;
        }
        return s.sende(text);
      },
    };
  };
  gespraech.nimmAudio(new Float32Array([1]));
  await warteBis(() => gesendet.length === 1);
  gespraech.nimmAudio(new Float32Array([2]));
  await warteBis(() => vonArt(ereignisse, "antwort_fertig").length === 1);

  assert.deepEqual(gesendet, ["Wie spät ist es?", "Wie spät ist es? Halt, was anderes."], "der erste Teil geht mit");
  assert.deepEqual(vonArt(ereignisse, "erkannt").map((e) => e.text), ["Wie spät ist es?", "Halt, was anderes."]);
  assert.deepEqual(vonArt(ereignisse, "mitgeschickt").map((e) => e.text), ["Wie spät ist es?"], "sichtbar, was mitging");
  assert.equal(vonArt(ereignisse, "antwort_fertig")[0].text, "Gern.");
});

test("Gespräch: Unterbrochen, bevor er antwortete, und dann nur ein Geräusch – die Antwort wird nachgeholt", async () => {
  const { gespraech, ereignisse, gesendet } = gespraechMitPlatzhaltern({ "Wie spät ist es?": "Acht Uhr." }, 20);
  let hoert = false;
  const umgebung = (gespraech as unknown as { umgebung: { sprachende: { hoertSprache: () => boolean }; erkenner: { erkenne: (s: Float32Array) => Promise<string> } } }).umgebung;
  umgebung.sprachende.hoertSprache = () => hoert;
  const erkenne = umgebung.erkenner.erkenne;
  umgebung.erkenner.erkenne = async (samples) => {
    await new Promise((weiter) => setTimeout(weiter, 30));
    return erkenne(samples);
  };
  // Erkennung dauert: Währenddessen beginnt ein Geräusch (VAD hört „Sprache“) und endet ohne Äußerung
  gespraech.nimmAudio(new Float32Array([1]));
  await warteBis(() => ereignisse.some((e) => e.art === "zustand" && e.zustand === "erkennt"));
  hoert = true;
  gespraech.nimmAudio(new Float32Array([0]));
  await warteBis(() => vonArt(ereignisse, "unterbrochen").length === 1);
  hoert = false;
  gespraech.nimmAudio(new Float32Array([0]));
  await warteBis(() => vonArt(ereignisse, "antwort_fertig").length === 1);
  assert.deepEqual(gesendet, ["Wie spät ist es?"], "genau einmal gesendet – in der nachgeholten Runde");
  assert.equal(vonArt(ereignisse, "erkannt")[0].text, "Wie spät ist es?", "auch die unterbrochene Runde zeigt, was erkannt wurde");
  assert.deepEqual(vonArt(ereignisse, "mitgeschickt").map((e) => e.titel), ["Noch unbeantwortet – jetzt beantwortet"]);
  assert.equal(vonArt(ereignisse, "antwort_fertig")[0].text, "Acht Uhr.");
});

test("Gespräch: Hat die Antwort schon begonnen, gilt das Gesagte als beantwortet – es geht nicht noch einmal mit", async () => {
  const lang = Array.from({ length: 20 }, (_, i) => `Satz ${i}.`).join(" ");
  const { gespraech, ereignisse, gesendet } = gespraechMitPlatzhaltern({ "Wie spät ist es?": lang, "Halt, was anderes.": "Gern." }, 10);
  gespraech.nimmAudio(new Float32Array([1]));
  await warteBis(() => vonArt(ereignisse, "antwort_teil").length >= 1);
  gespraech.nimmAudio(new Float32Array([2]));
  await warteBis(() => vonArt(ereignisse, "antwort_fertig").length === 1);
  assert.deepEqual(gesendet, ["Wie spät ist es?", "Halt, was anderes."]);
  assert.equal(vonArt(ereignisse, "mitgeschickt").length, 0);
});

test("Gespräch: Meldungen der App werden angesagt, sobald gerade nichts läuft – mit Hinweis für die Oberfläche", async () => {
  const { gespraech, ereignisse, gesendet } = gespraechMitPlatzhaltern({ "Wie spät ist es?": "Acht Uhr.", "[Meldung der App]\nDer Agent ist fertig.": "Der Agent ist fertig." }, 10);
  gespraech.nimmAudio(new Float32Array([1]));
  await warteBis(() => vonArt(ereignisse, "audio").length >= 1);
  gespraech.meldeApp("Der Agent ist fertig.", "Agent fertig");
  await warteBis(() => vonArt(ereignisse, "antwort_fertig").length === 2);
  assert.deepEqual(gesendet, ["Wie spät ist es?", "[Meldung der App]\nDer Agent ist fertig."], "die Meldung wartet, bis die Runde vorbei ist");
  assert.deepEqual(vonArt(ereignisse, "app_meldung").map((e) => [e.text, e.details]), [["Agent fertig", "[Meldung der App]\nDer Agent ist fertig."]], "kurze Zeile und der volle Text, der ans Modell ging");
});

test("Sprachassistent im Chat (E-112): Auftrag an den Agenten weitergeben, Stand abfragen, Rückfrage beantworten", async () => {
  let antwort = "";
  const { db, chat, postfach, gesendet, status } = aufbauen(async (text, sitzung) => {
    if (!text.includes("Report")) return;
    antwort = await sitzung.plattformTools.find((t) => t.name === "rueckfrage_stellen")!.fuehreAus({ frage: "In welches Paket?" });
  });
  const { id } = await chat.neueAufgabe();
  const werkzeuge = erstelleSprachWerkzeuge({ db, chat, postfach, aufgabeId: id });
  const rufe = (name: string, argumente: Record<string, unknown> = {}) => Promise.resolve(werkzeuge.find((w) => w.name === name)!.fuehreAus(argumente));

  assert.match(await rufe("an_agent_geben", { auftrag: "" }), /leer/);
  assert.match(await rufe("an_agent_geben", { auftrag: "Leg einen Report an" }), /Übergeben/);
  await warteBis(() => status(id) === "wartet");
  assert.deepEqual(gesendet, ["Leg einen Report an"], "der Agent des Chats bekommt den Auftrag als Nachricht");
  const nachricht = holeEreignisse(db, id).find((e) => e.art === "nutzer_nachricht");
  assert.equal(nachricht?.art === "nutzer_nachricht" && nachricht.quelle, "sprache", "im Chat als „per Sprache“ markiert");

  const stand = await rufe("stand_abfragen");
  const nr = postfach.fuerAufgabe(id)[0].nr;
  assert.match(stand, new RegExp(`Rückfrage #${nr}: In welches Paket\\?`));
  assert.match(stand, /wartet auf eine Entscheidung/);

  assert.match(await rufe("entscheiden", { nr: 999, entscheidung: "freigeben" }), /keinen Eintrag #999/);
  assert.match(await rufe("entscheiden", { nr, entscheidung: "antworten", text: "$TMP" }), /übergeben/);
  await warteBis(() => status(id) === "bereit");
  assert.equal(antwort, "Antwort des Nutzers:\n$TMP");
});

test("Sprachassistent beauftragt direkt (E-118): Auftrag läuft im Chat als eigene Runde, er wartet nicht, das Ergebnis kommt als Meldung", async () => {
  let freigabe: (() => void) | null = null;
  const weiter = new Promise<void>((los) => (freigabe = los));
  const { db, chat, status } = aufbauen(async (text, sitzung, m) => {
    if (sitzung.agentName === "Leitung") {
      await weiter;
      return m({ art: "agent_nachricht", text: "Modul steht." });
    }
    m({ art: "agent_nachricht", text: "Ich bin der Agent des Chats." });
  });
  const auftraege = new ChatAuftraege(db, chat);
  richteSprachAgentenEin(db);
  const leitung = legeNeuenAn(db, { name: "Leitung", auftrag: "Ich leite größere Vorhaben." });
  const sprache = holeAgent(db, sprachAgentId)!;
  aendereAgent(db, sprachAgentId, { ...sprache, beauftragt: [leitung.id], maxAuftraege: 1 });
  const { id } = await chat.neueAufgabe();

  const ergebnisse: string[] = [];
  let runde = 1;
  const werkzeug = sprachAuftragsWerkzeug({ db, auftraege, aufgabeId: id, runde: () => runde, ergebnis: (name, nr, a) => ergebnisse.push(`${name} #${nr}: ${a.text}`) })!;
  assert.deepEqual((werkzeug.parameter as any).properties.agent.enum, [leitung.id]);
  assert.match(werkzeug.beschreibung, /Kehrt sofort zurück/);

  assert.match(await werkzeug.fuehreAus({ agent: leitung.id, auftrag: "Bau das Modul." }), /^Auftrag #1 an Leitung erteilt/);
  assert.match(await werkzeug.fuehreAus({ agent: leitung.id, auftrag: "Noch eins." }), /Limit von 1 Aufträgen/, "Höchstzahl je Äußerung");
  // Im Chat: eigene Runde, als „per Sprache“ markiert, darunter der Auftrag
  const ereignisse = holeEreignisse(db, id);
  const nachricht = ereignisse.find((e) => e.art === "nutzer_nachricht");
  assert.ok(nachricht?.art === "nutzer_nachricht" && nachricht.quelle === "sprache" && nachricht.text === "Auftrag an Leitung: Bau das Modul.");
  assert.ok(ereignisse.some((e) => e.art === "auftrag_start" && e.agentName === "Leitung"));
  assert.notEqual(status(id), "arbeitet", "der Agent des Chats arbeitet dabei nicht");

  freigabe!();
  await warteBis(() => ergebnisse.length === 1);
  assert.equal(ergebnisse[0], "Leitung #1: Ergebnis von Leitung (Auftrag #1):\nModul steht.");

  // Neue Äußerung: Die Höchstzahl gilt wieder; arbeitet der Agent des Chats, wird abgelehnt
  runde = 2;
  chat.nimmNachrichtAn(id, "Mach was.");
  assert.match(await werkzeug.fuehreAus({ agent: leitung.id, auftrag: "Jetzt." }), /Nicht ausgeführt: Der Agent des Chats arbeitet gerade/);
  await warteBis(() => status(id) === "bereit");
  assert.match(await werkzeug.fuehreAus({ agent: leitung.id, auftrag: "Jetzt." }), /^Auftrag #1 an Leitung erteilt/);
  await warteBis(() => ergebnisse.length === 2);

  // Ohne „Darf beauftragen“ gibt es das Werkzeug nicht
  aendereAgent(db, sprachAgentId, { ...holeAgent(db, sprachAgentId)!, beauftragt: [] });
  assert.equal(sprachAuftragsWerkzeug({ db, auftraege, aufgabeId: id, runde: () => 1, ergebnis: () => {} }), null);
});

test("Simulation: Sprachassistent beauftragt per Sprache die Leitung, die verschachtelt weiter beauftragt – im Chat entsteht der Baum", async () => {
  const { db, einstellungen, aufrufer } = aufbauen();
  const chat = new ChatDienst(db, new SimulationsLaufzeit(aufrufer), einstellungen);
  const auftraege = new ChatAuftraege(db, chat);
  richteSprachAgentenEin(db);
  const ohneTools = { mcpServer: [] as string[] };
  const entwickler = legeNeuenAn(db, { name: "Entwickler", auftrag: "Ich entwickle." });
  aendereAgent(db, entwickler.id, { ...holeAgent(db, entwickler.id)!, ...ohneTools });
  const unter = legeNeuenAn(db, { name: "Unterleitung", auftrag: "Ich leite ein Modul." });
  aendereAgent(db, unter.id, { ...holeAgent(db, unter.id)!, ...ohneTools, beauftragt: [entwickler.id] });
  const leitung = legeNeuenAn(db, { name: "Leitung", auftrag: "Ich leite das Projekt." });
  aendereAgent(db, leitung.id, { ...holeAgent(db, leitung.id)!, ...ohneTools, beauftragt: [unter.id] });
  aendereAgent(db, sprachAgentId, { ...holeAgent(db, sprachAgentId)!, beauftragt: [leitung.id] });
  const { id } = await chat.neueAufgabe();

  const meldungen: string[] = [];
  const werkzeuge = [
    ...erstelleSprachWerkzeuge({ db, chat, postfach: undefined as never, aufgabeId: id }),
    sprachAuftragsWerkzeug({ db, auftraege, aufgabeId: id, runde: () => 1, ergebnis: (name, nr) => meldungen.push(`${name} #${nr}`) })!,
  ];
  const gesprochen: string[] = [];
  const sitzung = await new SimulationsLaufzeit(aufrufer).starte(
    { agentName: "Sprachassistent", auftrag: "", modell: "", denkaufwand: "", kontext: "standard", workspaceOrdner: einstellungen.workspaceOrdner, mcpServer: [], gateway: undefined as never, plattformTools: werkzeuge, skillOrdner: [], abgeschalteteSkills: [], skillLeseOrdner: [], nurGespraech: true },
    (e) => void (e.art === "agent_schreibt" && gesprochen.push(e.textTeil)),
  );
  await sitzung.sende("[Der Nutzer sagt]\nGib der Leitung den Auftrag, das Modul zu bauen.");
  assert.match(gesprochen.join(""), /Leitung kümmert sich darum/);
  await warteBis(() => meldungen.length === 1, 10000);
  assert.deepEqual(meldungen, ["Leitung #1"]);

  const baum = Object.values(ablaufDesChats(db, id, (a) => chat.istBeschaeftigt(a)));
  assert.deepEqual(baum.map((k) => [k.titel, k.status]), [["Auftrag an Leitung", "fertig"]]);
  const zweite = baum[0].kinder.filter((k) => k.art === "auftrag");
  assert.deepEqual(zweite.map((k) => k.titel), ["Auftrag an Unterleitung"]);
  assert.deepEqual(zweite[0].kinder.filter((k) => k.art === "auftrag").map((k) => k.titel), ["Auftrag an Entwickler"]);
});

test("Sprachassistent kann den Agenten des Chats wechseln, aber nicht zu sich selbst", async () => {
  const { db, chat, postfach } = aufbauen();
  richteSprachAgentenEin(db);
  const doku = legeNeuenAn(db, { name: "Doku-Agent", auftrag: "Du schreibst Dokumentation. Sonst nichts." });
  const { id } = await chat.neueAufgabe();
  const werkzeuge = erstelleSprachWerkzeuge({ db, chat, postfach, aufgabeId: id });
  const rufe = (name: string, argumente: Record<string, unknown> = {}) => Promise.resolve(werkzeuge.find((w) => w.name === name)!.fuehreAus(argumente));

  const liste = await rufe("agenten_auflisten");
  assert.match(liste, /- Test \(zuständig\)/);
  assert.match(liste, /- Doku-Agent: Du schreibst Dokumentation\./);
  assert.doesNotMatch(liste, /Sprachassistent/);

  assert.match(await rufe("agent_wechseln", { agent: "doku-agent" }), /Gewechselt: Doku-Agent ist jetzt zuständig\./);
  assert.equal(holeAufgabe(db, id)?.agentId, doku.id);
  assert.match(await rufe("agent_wechseln", { agent: "Doku" }), /schon zuständig/);
  assert.match(await rufe("agent_wechseln", { agent: "Sprachassistent" }), /Keinen eindeutigen Agenten/);
});

test("Sprechen: nichts unsichtbar – Werkzeug-Aufrufe und der mitgeschickte Stand des Chats gehen an die Oberfläche", async () => {
  const ereignisse: SprachEreignis[] = [];
  const gesendet: string[] = [];
  let empfaenger: (ereignis: Ereignis) => void = () => {};
  const gespraech = new Gespraech("g2", {
    erkenner: { erkenne: async () => "Wie ist der Stand?" },
    sprecher: { sprich: async () => ({ samples: new Float32Array(10), sampleRate: 22050 }) },
    sprachende: { nimm: (samples) => [samples], hoertSprache: () => false, zuruecksetzen: () => {} },
    sitzung: async (neu) => {
      empfaenger = neu;
      return {
        id: "s2",
        async sende(text) {
          gesendet.push(text);
          empfaenger({ art: "tool_start", aufrufId: "a1", toolName: "stand_abfragen", argumente: {} });
          empfaenger({ art: "tool_ende", aufrufId: "a1", erfolgreich: true, ergebnis: "Der Agent arbeitet gerade." });
          empfaenger({ art: "agent_schreibt", textTeil: "Er arbeitet noch." });
        },
        async abbrechen() {},
        async trennen() {},
      };
    },
    melde: (ereignis) => ereignisse.push(ereignis),
    verbrauch: () => {},
    kontext: () => "Chat „Test“. Der Agent arbeitet gerade.",
  });
  gespraech.nimmAudio(new Float32Array([1]));
  await warteBis(() => vonArt(ereignisse, "antwort_fertig").length === 1);

  assert.deepEqual(vonArt(ereignisse, "mitgeschickt").map((e) => e.text), ["Chat „Test“. Der Agent arbeitet gerade."]);
  assert.match(gesendet[0], /^\[Stand des Chats\]\nChat „Test“[\s\S]*\[Der Nutzer sagt\]\nWie ist der Stand\?$/);
  const aufrufe = vonArt(ereignisse, "werkzeug");
  assert.deepEqual(
    aufrufe.map((a) => [a.name, a.ende?.ergebnis ?? null]),
    [["stand_abfragen", null], ["stand_abfragen", "Der Agent arbeitet gerade."]],
    "erst der Aufruf, dann dasselbe mit Ergebnis",
  );
});

test("Agenten-Seite: Werkzeuge, Regeln und Meldungen des Sprachassistenten stehen offen da", () => {
  const info = SprachDienst.agentInfo();
  assert.deepEqual(info.werkzeuge.map((w) => w.name), ["an_agent_geben", "stand_abfragen", "entscheiden", "agenten_auflisten", "agent_wechseln", "agent_anhalten", "agent_beauftragen"]);
  assert.ok(info.werkzeuge.every((w) => w.beschreibung.length > 20));
  assert.match(info.werkzeuge.at(-1)!.beschreibung, /^Nur, wenn unter „Darf beauftragen“/);
  assert.match(info.regeln, /an_agent_geben[\s\S]*agent_beauftragen/);
  assert.equal(info.meldungen.length, 4);
});
