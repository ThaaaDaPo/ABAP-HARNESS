// „Keep“ und Entwürfe (E-109): Tools nur für die App – wie „Rückgängig“ (zuruecknehmen.ts) gibt es sie
// nur, wenn die App den ADT-MCP mit --app startet; der Agent sieht sie nie. Alles läuft ohne KI.
//
// - behalten:           David behält die Änderungen an einem Objekt. Was im Arbeitsordner noch nicht
//                       gespeichert ist, wird gespeichert (mit Syntaxprüfung), dann wird aktiviert.
// - entwurf_vergleich:  Stand im System gegen die ungespeicherten Dateien – für den Vergleich im Chat.
// - entwurf_verwerfen:  ungespeicherte Änderungen verwerfen: die Dateien wieder vom System holen.
// Die Paket-Sperre gilt auch hier.
import { ToolFehler, type ToolDefinition } from "../gemeinsam/mini-server.ts";
import { aenderungsHinweis } from "../../gemeinsam/aenderungs-hinweis.ts";
import type { AdtEntwurfsVergleich } from "../../gemeinsam/typen.ts";
import { teilBeschreibung } from "./objektarten.ts";
import { auschecken, findeOderFehler, lokaleTeile, pruefePaket, speichere, type AdtKontext } from "./werkzeuge.ts";
import { einheitlich, pruefsumme } from "./workspace.ts";

function objektName(wert: unknown): string {
  const name = String(wert ?? "").trim().toUpperCase();
  if (!name) throw new ToolFehler("Bitte den Namen des Objekts angeben.");
  return name;
}

async function behalten(k: AdtKontext, name: string, ids: string[]): Promise<string> {
  const stand = k.workspace.leseStand(name);
  const objekt = await findeOderFehler(k, name, stand?.art);
  pruefePaket(k, objekt);

  // Erst speichern, was noch nicht gespeichert ist (der Agent hat geändert, aber nicht gespeichert)
  let gespeichert: string | null = null;
  if (stand) {
    const ergebnis = await speichere(k, name);
    if (ergebnis.aenderung) {
      gespeichert = ergebnis.aenderung.id;
      ids = [...ids, ergebnis.aenderung.id];
    }
  }

  const aktivierung = await k.gegenstelle.aktiviere([objekt]);
  if (!aktivierung.erfolgreich) {
    const gruende = aktivierung.meldungen.map((m) => `Zeile ${m.zeile}: ${m.text}`).join("; ") || "SAP nennt keinen Grund";
    throw new ToolFehler(`${name}${gespeichert ? " ist gespeichert, aber" : ""} nicht aktiviert: ${gruende}`);
  }

  const text = `${name} behalten – ${gespeichert ? "gespeichert und " : ""}aktiv.`;
  for (const id of ids) {
    const aenderung = k.workspace.leseAenderung(id);
    if (!aenderung || aenderung.objekt.name !== name || aenderung.zurueckgenommen) continue;
    aenderung.behalten = { zeit: new Date().toISOString(), text };
    k.workspace.schreibeAenderung(aenderung);
  }
  // Die Nummer des neuen Änderungssatzes braucht die App, damit er im Chat unter der Runde erscheint
  return gespeichert ? `${text} ${aenderungsHinweis(gespeichert)}` : text;
}

async function vergleich(k: AdtKontext, name: string): Promise<AdtEntwurfsVergleich> {
  const stand = k.workspace.leseStand(name);
  if (!stand) throw new ToolFehler(`${name} ist nicht ausgecheckt.`);
  const objekt = await findeOderFehler(k, name, stand.art);
  const teile: AdtEntwurfsVergleich["teile"] = [];
  for (const { teil, quelltext } of lokaleTeile(k, objekt)) {
    if (pruefsumme(quelltext) === stand.teile[teil]) continue;
    teile.push({
      teil,
      beschreibung: teilBeschreibung(teil),
      datei: k.workspace.anzeige(k.workspace.pfad(objekt.name, objekt.art, teil)),
      vorher: einheitlich((await k.gegenstelle.lies(objekt, teil)) ?? ""),
      nachher: quelltext,
    });
  }
  return { name, teile };
}

export function erstelleBehaltenWerkzeuge(kontext: () => Promise<AdtKontext>): ToolDefinition[] {
  return [
    {
      name: "behalten",
      beschreibung: "Nur für die App: Änderungen an einem Objekt behalten – Ungespeichertes speichern, dann aktivieren.",
      nurLesend: false,
      parameter: {
        type: "object",
        properties: { name: { type: "string" }, ids: { type: "array", items: { type: "string" } } },
        required: ["name"],
      },
      ausfuehren: async (a) => {
        const ids = Array.isArray(a.ids) ? a.ids.map(String) : [];
        return behalten(await kontext(), objektName(a.name), ids);
      },
    },
    {
      name: "entwurf_vergleich",
      beschreibung: "Nur für die App: ungespeicherte Änderungen eines Objekts gegen den Stand im System (JSON).",
      nurLesend: true,
      parameter: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
      ausfuehren: async (a) => JSON.stringify(await vergleich(await kontext(), objektName(a.name))),
    },
    {
      name: "entwurf_verwerfen",
      beschreibung: "Nur für die App: ungespeicherte Änderungen eines Objekts verwerfen (Dateien neu vom System holen).",
      nurLesend: false,
      parameter: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
      ausfuehren: async (a) => {
        const k = await kontext();
        const name = objektName(a.name);
        const objekt = await findeOderFehler(k, name, k.workspace.leseStand(name)?.art);
        await auschecken(k, objekt, true);
        return `Ungespeicherte Änderungen an ${name} verworfen – die Dateien entsprechen wieder dem Stand im System.`;
      },
    },
  ];
}
