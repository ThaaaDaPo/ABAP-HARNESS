// Entwürfe: ausgecheckte Objekte, deren Dateien im Arbeitsordner vom zuletzt gespeicherten Stand
// abweichen – der Agent hat geändert, aber nicht gespeichert. Die App zeigt sie im Chat unter der Antwort
// (Keep speichert und aktiviert, Undo verwirft). Das Erkennen geht rein lokal über die Prüfsummen in
// abap/.adt/<name>.json, ohne SAP – die App fragt es nach jedem Lauf ab, und dabei soll sich keine
// Anmeldung öffnen.
import fs from "node:fs";
import path from "node:path";
import type { AdtEntwurf } from "../../gemeinsam/typen.ts";
import { arten, dateiName, istArt } from "./objektarten.ts";
import { pruefsumme, type Stand } from "./workspace.ts";

export function findeEntwuerfe(workspaceOrdner: string): AdtEntwurf[] {
  const abap = path.join(workspaceOrdner, "abap");
  const adt = path.join(abap, ".adt");
  if (!fs.existsSync(adt)) return [];
  const entwuerfe: AdtEntwurf[] = [];
  for (const name of fs.readdirSync(adt)) {
    if (!name.endsWith(".json")) continue;
    let stand: Stand;
    try {
      stand = JSON.parse(fs.readFileSync(path.join(adt, name), "utf8"));
    } catch {
      continue;
    }
    if (!istArt(stand.art)) continue;
    const dateien = arten[stand.art].teile.flatMap((teil) => {
      const datei = dateiName(stand.name, stand.art, teil);
      const pfad = path.join(abap, datei);
      if (!fs.existsSync(pfad)) return [];
      return pruefsumme(fs.readFileSync(pfad, "utf8")) === stand.teile[teil] ? [] : [`abap/${datei}`];
    });
    if (dateien.length > 0) entwuerfe.push({ name: stand.name, art: stand.art, dateien });
  }
  return entwuerfe;
}
