// Wie die Argumente eines Tool-Aufrufs im Postfach und in der Vorschlagskarte erscheinen – lesbar statt
// als JSON. Die echten Jira- und Confluence-Server am Firmenrechner benennen ihre Argumente selbst; die
// App kennt ihre Namen nicht. Deshalb wird nach üblichen Namen gesucht (issueKey, schluessel, status,
// title, body …), nicht nach bestimmten Tools. Passt nichts, bleibt es bei einer Tabelle der Felder;
// das JSON ist immer per Klick zu haben.

export type FeldArt =
  /** kurzer Wert in der Tabelle */
  | "kurz"
  /** längerer Text als Markdown (Kommentar, Beschreibung, Seiteninhalt) */
  | "markdown"
  /** HTML, z. B. Confluence-Speicherformat – als gereinigte Vorschau */
  | "html"
  /** Quelltext oder sonstiger langer Text: unverändert in Festbreitenschrift */
  | "text"
  /** Liste oder Objekt: als JSON */
  | "json";

export interface Feld {
  name: string;
  art: FeldArt;
  wert: string;
}

export interface Darstellung {
  /** Eine Zeile, die sagt, was passiert – z. B. „ABAP-124 → In Arbeit“. Null, wenn nichts erkannt wird. */
  kurzfassung: string | null;
  felder: Feld[];
}

const namen = {
  ticket: ["issuekey", "issue_key", "issueidorkey", "issue", "ticket", "ticketkey", "ticket_key", "schluessel", "key", "issueid"],
  status: ["status", "zielstatus", "transition", "transitionname", "transition_name", "newstatus", "new_status", "nach", "to"],
  titel: ["title", "titel", "summary", "zusammenfassung", "pagetitle", "page_title", "name"],
  bereich: ["space", "spacekey", "space_key", "bereich", "project", "projectkey", "project_key", "projekt"],
  kommentar: ["comment", "kommentar", "commentbody", "comment_body"],
  inhalt: ["body", "inhalt", "content", "text", "description", "beschreibung", "nachricht", "message", "value"],
  quelltext: ["quelltext", "source", "sourcecode", "source_code", "code", "abap"],
};

const klein = (name: string) => name.toLowerCase();
const gehoertZu = (name: string, liste: string[]) => liste.includes(klein(name));

/** Sieht der Text nach HTML aus (Confluence-Speicherformat, Jira-Rendering)? */
export function istHtml(text: string): boolean {
  return /<\/?(p|h[1-6]|ul|ol|li|table|tr|td|th|div|strong|em|br|ac:[a-z-]+|ri:[a-z-]+)(\s[^>]*)?\/?>/i.test(text);
}

/** Text eines Werts, auch bei Zahlen und Wahrheitswerten. Objekte als eingerücktes JSON. */
function alsText(wert: unknown): string {
  if (typeof wert === "string") return wert;
  if (typeof wert === "number" || typeof wert === "boolean" || wert === null) return String(wert);
  return JSON.stringify(wert, null, 2);
}

/** Text aus einem Wert, der selbst ein Objekt sein kann (Jira: status: { name: "In Arbeit" }) */
function kurzerText(wert: unknown): string | null {
  if (typeof wert === "string" || typeof wert === "number") return String(wert).trim() || null;
  if (wert && typeof wert === "object" && !Array.isArray(wert)) {
    const o = wert as Record<string, unknown>;
    for (const schluessel of ["name", "key", "id", "value"]) if (typeof o[schluessel] === "string" || typeof o[schluessel] === "number") return String(o[schluessel]);
  }
  return null;
}

function feldArt(name: string, wert: unknown): FeldArt {
  if (wert !== null && typeof wert === "object") return "json";
  const text = alsText(wert);
  if (gehoertZu(name, namen.quelltext)) return "text";
  if (istHtml(text)) return "html";
  const lang = text.length > 120 || text.includes("\n");
  if (!lang) return "kurz";
  return gehoertZu(name, namen.inhalt) || gehoertZu(name, namen.kommentar) ? "markdown" : "text";
}

function finde(argumente: Record<string, unknown>, liste: string[]): string | null {
  for (const [name, wert] of Object.entries(argumente)) if (gehoertZu(name, liste)) return kurzerText(wert);
  return null;
}

function kurzfassung(argumente: Record<string, unknown>): string | null {
  const ticket = finde(argumente, namen.ticket);
  const status = finde(argumente, namen.status);
  const titel = finde(argumente, namen.titel);
  const bereich = finde(argumente, namen.bereich);
  const kommentar = Object.keys(argumente).some((n) => gehoertZu(n, namen.kommentar));
  if (ticket && status) return `${ticket} → ${status}`;
  if (ticket && kommentar) return `Kommentar an ${ticket}`;
  if (titel && bereich) return `„${titel}“ im Bereich ${bereich}`;
  if (ticket) return ticket;
  if (titel) return `„${titel}“`;
  return null;
}

export function stelleDar(argumente: unknown): Darstellung {
  if (!argumente || typeof argumente !== "object" || Array.isArray(argumente)) {
    return { kurzfassung: null, felder: argumente === null || argumente === undefined ? [] : [{ name: "", art: "json", wert: alsText(argumente) }] };
  }
  const objekt = argumente as Record<string, unknown>;
  // Kurze Felder zuerst (Tabelle), die langen danach als Vorschau
  const felder = Object.entries(objekt).map(([name, wert]) => ({ name, art: feldArt(name, wert), wert: alsText(wert) }));
  felder.sort((a, b) => Number(a.art !== "kurz") - Number(b.art !== "kurz"));
  return { kurzfassung: kurzfassung(objekt), felder };
}
