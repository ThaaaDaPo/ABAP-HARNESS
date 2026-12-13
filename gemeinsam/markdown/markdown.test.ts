// Kopf und Abschnitte einer Markdown-Datei: Zerlegen und wieder Zusammensetzen darf nichts verändern,
// und Änderungen im Editor treffen nur die gemeinte Stelle. npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { aendereAbschnitt, neuerAbschnitt, ordne, setzeZusammen, sichtbarerText, zerlegeAbschnitte } from "./abschnitte.ts";
import { alsYamlWert, fuegeKopfAn, kopfMit, kopfOhne, leseFrontmatter, leseKopfWerte, setzeKopfWert, trenneKopf } from "./kopf.ts";

const skill = `---
name: abap-review
description: >
  Prüft ABAP-Klassen auf Clean ABAP.
  Benutzen bei Reviews.
metadata:
  author: david
  version: "1.0"
license: MIT
---

# ABAP-Review

Kurze Einleitung.

## Workflow

1. Syntax prüfen
2. Code:

\`\`\`abap
# kein Abschnitt
\`\`\`

### Unterpunkt
Text

## Beispiele ##
Ende`;

test("Kopf: einfache, mehrzeilige und verschachtelte Werte", () => {
  const { innen, rumpf } = trenneKopf(skill);
  assert.ok(innen !== null);
  assert.ok(rumpf.startsWith("\n# ABAP-Review"));
  assert.deepEqual(leseKopfWerte(innen), {
    name: "abap-review",
    description: "Prüft ABAP-Klassen auf Clean ABAP. Benutzen bei Reviews.",
    license: "MIT",
  });
  assert.equal(fuegeKopfAn(innen, rumpf), skill);
  assert.deepEqual(leseFrontmatter("---\n---\nText").kopf, {});
  assert.equal(trenneKopf("---\n---\nText").innen, "");
  assert.equal(leseFrontmatter('---\ndescription: "Zeile 1\\nZeile 2"\n---\n').kopf.description, "Zeile 1\nZeile 2");
});

test("Kopf: Wert setzen, entfernen, anhängen – der Rest bleibt", () => {
  const { innen } = trenneKopf(skill);
  const neu = setzeKopfWert(innen!, "description", "Prüft Klassen: gründlich");
  assert.equal(leseKopfWerte(neu).description, "Prüft Klassen: gründlich");
  assert.ok(neu.includes('description: "Prüft Klassen: gründlich"'));
  assert.ok(neu.includes("metadata:\n  author: david"));
  assert.equal(leseKopfWerte(setzeKopfWert(neu, "license", null)).license, undefined);
  assert.ok(setzeKopfWert("name: x\n", "compatibility", "Node 22").endsWith("compatibility: Node 22\n"));
  assert.equal(alsYamlWert("ja"), "ja");
  assert.equal(alsYamlWert("true"), '"true"');
  assert.equal(alsYamlWert("**/*.abap"), '"**/*.abap"');
});

test("Kopf: übrige Angaben getrennt bearbeiten", () => {
  const { innen } = trenneKopf(skill);
  const uebrige = kopfOhne(innen, ["name", "description", "license"]);
  assert.equal(uebrige, 'metadata:\n  author: david\n  version: "1.0"');
  const neu = kopfMit(innen, ["name", "description", "license"], "metadata:\n  author: anna");
  assert.deepEqual(leseKopfWerte(neu).name, "abap-review");
  assert.ok(neu.endsWith("license: MIT\nmetadata:\n  author: anna"));
});

test("Abschnitte: Zerlegen und Zusammensetzen ergibt denselben Text", () => {
  const { rumpf } = trenneKopf(skill);
  const abschnitte = zerlegeAbschnitte(rumpf);
  assert.deepEqual(
    abschnitte.map((a) => [a.ebene, a.titel]),
    [
      [0, ""],
      [1, "ABAP-Review"],
      [2, "Workflow"],
      [2, "Beispiele"],
    ],
  );
  assert.equal(setzeZusammen(abschnitte), rumpf);
  // # im Codeblock und ### sind keine eigenen Abschnitte
  assert.ok(abschnitte[2].text.includes("# kein Abschnitt") && abschnitte[2].text.includes("### Unterpunkt"));
  assert.equal(sichtbarerText(abschnitte[1]), "Kurze Einleitung.");
  for (const text of ["", "ohne Überschrift", "## Nur Titel", "a\r\n## B\r\nc\r\n"]) assert.equal(setzeZusammen(zerlegeAbschnitte(text)), text);
});

test("Abschnitte: ändern, einfügen und verschieben", () => {
  const abschnitte = zerlegeAbschnitte("# Titel\n\nText\n\n## Workflow\n\n1. a\n## Ende\nx");
  const geaendert = [...abschnitte];
  geaendert[2] = aendereAbschnitt(abschnitte[2], "Workflow", "1. a\n2. b");
  assert.equal(setzeZusammen(geaendert), "# Titel\n\nText\n\n## Workflow\n\n1. a\n2. b\n\n## Ende\nx");
  // Gleicher Titel: die Überschrift bleibt Zeichen für Zeichen
  assert.equal(geaendert[2].zeile, "## Workflow\n");

  const eingefuegt = ordne([...abschnitte, neuerAbschnitt("Beispiele", "Eingabe → Ausgabe")]);
  assert.equal(setzeZusammen(eingefuegt), "# Titel\n\nText\n\n## Workflow\n\n1. a\n\n## Ende\nx\n\n## Beispiele\n\nEingabe → Ausgabe\n\n");

  const vertauscht = ordne([abschnitte[0], abschnitte[1], abschnitte[3], abschnitte[2]]);
  assert.equal(setzeZusammen(vertauscht), "# Titel\n\nText\n\n## Ende\nx\n\n## Workflow\n\n1. a\n");
});
