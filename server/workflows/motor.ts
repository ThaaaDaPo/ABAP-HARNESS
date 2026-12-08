// Die Workflow-Engine: führt die Definition eines Laufs aus (ein Snapshot – Änderungen im Builder
// wirken erst beim nächsten Lauf). Bewusst klein: keine Bedingungen, keine Schleifen, keine Ausdrücke.
//
// Reihenfolge: nach den Verbindungen (bei Gleichstand die Reihenfolge in der Datei), ein Baustein nach
// dem anderen. Daten: Jeder Agent und Orchestrator bekommt die Eingaben und die Ergebnisse aller
// Bausteine vor ihm – ohne Zuordnung.
//
// Stapelverarbeitung: Ein Agent oder Orchestrator mit Stapel läuft für jedes Element einer Liste als
// eigene Teilausführung, höchstens `parallel` gleichzeitig. Wartet eine auf eine Freigabe, warten nur
// sie; die anderen laufen weiter. Ein fehlgeschlagenes Element steht mit `fehler` im Ergebnis, der
// Stapel läuft weiter; nur wenn alle scheitern, scheitert der Baustein. Am Ende werden die Ergebnisse in
// der Reihenfolge der Liste zusammengeführt.
//
// Abbrechen einzeln (V-37): Hält David ein Element an, endet nur dieses (wie ein Fehler), der Stapel läuft
// weiter. Hält er einen ganzen Baustein an, startet kein weiteres Element mehr, alle laufenden enden, und
// der Lauf endet als fehlgeschlagen – „Erneut versuchen“ macht dort weiter. Den ganzen Lauf bricht
// der Workflow-Dienst ab (LaufAbbruch).
//
// Fortsetzen: Der Lauf beginnt vorne. Fertige Bausteine und fertige Teilausführungen liefern ihr
// gespeichertes Ergebnis, statt erneut zu laufen. Unfertige machen in ihrer Sitzung weiter (aufgabe.ts).
import { maxStapelElemente } from "../../gemeinsam/workflow/bausteine.ts";
import { erreichbarVomStart, knotenMitId, reihenfolge, vorgaenger } from "../../gemeinsam/workflow/graph.ts";
import { wertTyp } from "../../gemeinsam/workflow/schema.ts";
import type { ErgebnisAbschnitt, Knoten, KnotenVon, WorkflowDefinition } from "../../gemeinsam/workflow/typen.ts";
import * as laeufe from "../datenbank/workflow-laeufe.ts";
import { agentAusfuehren } from "./ausfuehrer/agent.ts";
import { KnotenFehler, LaufAbbruch, type AblaufUmgebung, type DatenTeil, type SchrittKontext, type StapelElement } from "./ausfuehrer/gemeinsam.ts";
import { orchestratorAusfuehren } from "./ausfuehrer/orchestrator.ts";
import { baueAbschnitt } from "./ausfuehrer/output.ts";

export interface MotorEnde {
  status: "erfolgreich" | "fehlgeschlagen" | "abgebrochen";
  ergebnis: ErgebnisAbschnitt[] | null;
  fehler: string | null;
}

type ArbeitsKnoten = KnotenVon<"agent"> | KnotenVon<"orchestrator">;

const istObjekt = (wert: unknown): wert is Record<string, unknown> => typeof wert === "object" && wert !== null && !Array.isArray(wert);

export class Motor {
  private lauf: laeufe.LaufIntern;
  private umgebung: AblaufUmgebung;
  /** Ergebnisse der Bausteine, die schon gelaufen sind */
  private ergebnisse = new Map<string, unknown>();

  constructor(lauf: laeufe.LaufIntern, umgebung: AblaufUmgebung) {
    this.lauf = lauf;
    this.umgebung = umgebung;
  }

  private get definition(): WorkflowDefinition {
    return this.lauf.definition!;
  }

  async fuehreAus(): Promise<MotorEnde> {
    if (!this.lauf.definition) return { status: "fehlgeschlagen", ergebnis: null, fehler: "Lauf im alten Format – lässt sich nicht mehr ausführen." };
    const abschnitte: ErgebnisAbschnitt[] = [];
    try {
      const { reihenfolge: liste, zyklus } = reihenfolge(this.definition);
      if (zyklus.length > 0) throw new KnotenFehler("validierung", `Kreis im Ablauf bei ${zyklus.map((k) => k.name).join(", ")}.`);
      const erreichbar = erreichbarVomStart(this.definition);
      for (const knoten of liste) {
        if (!erreichbar.has(knoten.id)) continue;
        this.pruefeAbbruch();
        const ausgabe = await this.knoten(knoten);
        this.ergebnisse.set(knoten.id, ausgabe);
        if (knoten.typ === "output") abschnitte.push(ausgabe as ErgebnisAbschnitt);
      }
      return { status: "erfolgreich", ergebnis: abschnitte, fehler: null };
    } catch (fehler) {
      if (fehler instanceof LaufAbbruch) return { status: "abgebrochen", ergebnis: null, fehler: fehler.message };
      if (fehler instanceof KnotenFehler) return { status: "fehlgeschlagen", ergebnis: null, fehler: fehler.message };
      return { status: "fehlgeschlagen", ergebnis: null, fehler: `Unerwarteter Fehler: ${(fehler as Error).message}` };
    }
  }

  /** Kontext für eine Zeile im Protokoll des Bausteins `knotenId` */
  private kontext(knotenId: string, schluessel: string, vorher: SchrittKontext["vorher"]): SchrittKontext {
    return {
      lauf: this.lauf,
      umgebung: this.umgebung,
      schluessel,
      vorher,
      vermerke: (angaben) => {
        laeufe.vermerkeImSchritt(this.umgebung.db, this.lauf.nr, schluessel, angaben);
        this.umgebung.geaendert();
      },
      pruefeAbbruch: () => {
        this.pruefeAbbruch();
        if (this.umgebung.istGestoppt(this.lauf.nr, knotenId)) throw new KnotenFehler("abbruch", "Von dir abgebrochen.");
      },
    };
  }

  /** Führt einen Baustein aus und liefert sein Ergebnis. Fertige Bausteine (Fortsetzen) laufen nicht noch einmal. */
  private async knoten(knoten: Knoten): Promise<unknown> {
    const { db } = this.umgebung;
    const nr = this.lauf.nr;
    const vorher = laeufe.holeSchritt(db, nr, knoten.id);
    if (vorher?.status === "fertig") return vorher.ergebnis;

    laeufe.beginneSchritt(db, nr, knoten.id, { knotenId: knoten.id, typ: knoten.typ, name: knoten.name, durchlauf: "", ebene: 0 });
    laeufe.setzeAktuellenSchritt(db, nr, knoten.name);
    this.umgebung.geaendert();
    const k = this.kontext(knoten.id, knoten.id, vorher);
    try {
      let ausgabe: unknown = null;
      let meldung: string | null = null;
      switch (knoten.typ) {
        case "start":
          k.vermerke({ eingabe: { ausloeser: this.lauf.ausloeser } });
          break;
        case "input":
          ausgabe = this.lauf.eingaben;
          break;
        case "agent":
        case "orchestrator":
          if (knoten.konfiguration.stapel) ({ ausgabe, meldung } = await this.stapel(knoten, k));
          else ausgabe = await this.arbeite(knoten, k);
          break;
        case "output": {
          const quelle = knotenMitId(this.definition, knoten.konfiguration.quelle);
          ausgabe = baueAbschnitt(knoten, this.ergebnisse, quelle?.name ?? knoten.konfiguration.quelle);
          break;
        }
      }
      laeufe.beendeSchritt(db, nr, knoten.id, { status: "fertig", ergebnis: ausgabe, meldung });
      return ausgabe;
    } catch (fehler) {
      if (fehler instanceof LaufAbbruch) {
        laeufe.beendeSchritt(db, nr, knoten.id, { status: "abgebrochen", meldung: fehler.message, fehlerArt: "abbruch" });
        throw fehler;
      }
      const f = fehler instanceof KnotenFehler ? fehler : new KnotenFehler("technisch", `Unerwarteter Fehler: ${(fehler as Error).message}`);
      if (f.roh !== undefined) laeufe.vermerkeImSchritt(db, nr, knoten.id, { roh: f.roh });
      const angehalten = f.art === "abbruch";
      laeufe.beendeSchritt(db, nr, knoten.id, { status: angehalten ? "abgebrochen" : "fehler", meldung: f.message, fehlerArt: f.art });
      if (angehalten) throw new KnotenFehler(f.art, `„${knoten.name}“ wurde von dir angehalten. „Erneut versuchen“ macht dort weiter; Fertiges bleibt.`, f.roh);
      throw new KnotenFehler(f.art, `„${knoten.name}“: ${f.message}`, f.roh);
    } finally {
      this.umgebung.geaendert();
    }
  }

  /**
   * Daten für einen Agenten oder Orchestrator: die Ergebnisse aller Bausteine davor (Input je Feld).
   * Bei einer Teilausführung fehlt die Liste, über die der Stapel läuft – dafür gibt es das Element.
   */
  private daten(knoten: ArbeitsKnoten, mitStapel: boolean): DatenTeil[] {
    const teile: DatenTeil[] = [];
    for (const davor of vorgaenger(this.definition, knoten.id)) {
      if (!this.ergebnisse.has(davor.id)) continue;
      const wert = this.ergebnisse.get(davor.id);
      if (davor.typ === "input") {
        for (const feld of davor.konfiguration.felder) if (istObjekt(wert) && wert[feld.name] !== undefined) teile.push({ name: feld.titel || feld.name, wert: wert[feld.name] });
        continue;
      }
      if (davor.typ !== "agent" && davor.typ !== "orchestrator") continue;
      const stapel = knoten.konfiguration.stapel;
      if (mitStapel && stapel && stapel.quelle === davor.id) {
        // Nur die Liste fällt weg; andere Felder desselben Ergebnisses bleiben
        if (!stapel.feld || !istObjekt(wert)) continue;
        const { [stapel.feld]: _liste, ...rest } = wert;
        if (Object.keys(rest).length > 0) teile.push({ name: davor.name, wert: rest });
        continue;
      }
      teile.push({ name: davor.name, wert });
    }
    return teile;
  }

  private arbeite(knoten: ArbeitsKnoten, k: SchrittKontext, element?: StapelElement): Promise<unknown> {
    const daten = this.daten(knoten, element !== undefined);
    return knoten.typ === "agent" ? agentAusfuehren(knoten, k, daten, element) : orchestratorAusfuehren(knoten, k, daten, element);
  }

  /** Stapelverarbeitung: je Element eine Teilausführung, höchstens `parallel` gleichzeitig. */
  private async stapel(knoten: ArbeitsKnoten, k: SchrittKontext): Promise<{ ausgabe: unknown[]; meldung: string }> {
    const stapel = knoten.konfiguration.stapel!;
    const quelle = knotenMitId(this.definition, stapel.quelle);
    const ort = `„${quelle?.name ?? stapel.quelle}“${stapel.feld ? ` › ${stapel.feld}` : ""}`;
    let liste = this.ergebnisse.get(stapel.quelle);
    if (stapel.feld) liste = istObjekt(liste) ? liste[stapel.feld] : undefined;
    if (!Array.isArray(liste)) throw new KnotenFehler("eingabe", `${ort} ist keine Liste, sondern ${wertTyp(liste)}.`);
    if (liste.length > maxStapelElemente) {
      throw new KnotenFehler("eingabe", `${ort} hat ${liste.length} Einträge – höchstens ${maxStapelElemente} sind erlaubt. Bitte die Liste vorher eingrenzen.`);
    }
    const elemente = liste;
    const anzahl = elemente.length;
    const eintraege: Record<string, unknown>[] = new Array(anzahl);
    let erledigt = 0;
    let fehlgeschlagen = 0;
    let abbruch: LaufAbbruch | null = null;
    let naechster = 0;
    const stand = () => `${erledigt}/${anzahl} erledigt${fehlgeschlagen > 0 ? `, ${fehlgeschlagen} fehlgeschlagen` : ""}`;
    k.vermerke({ meldung: anzahl === 0 ? "Die Liste ist leer – nichts zu tun." : stand() });

    // Hält David den Baustein an, startet kein weiteres Element mehr
    const gestoppt = () => this.umgebung.istGestoppt(this.lauf.nr, knoten.id);
    const arbeiter = async () => {
      while (abbruch === null && !gestoppt() && naechster < anzahl) {
        const index = naechster++;
        try {
          eintraege[index] = await this.element(knoten, { wert: elemente[index], index, anzahl });
        } catch (fehler) {
          if (fehler instanceof LaufAbbruch) {
            abbruch = fehler;
            return;
          }
          eintraege[index] = { fehler: fehler instanceof Error ? fehler.message : String(fehler) };
          fehlgeschlagen++;
        }
        erledigt++;
        k.vermerke({ meldung: stand() });
      }
    };
    await Promise.all(Array.from({ length: Math.min(stapel.parallel, anzahl) }, arbeiter));
    if (abbruch) throw abbruch;
    k.pruefeAbbruch();
    if (anzahl > 0 && fehlgeschlagen === anzahl) {
      throw new KnotenFehler("technisch", `Alle ${anzahl} Elemente sind fehlgeschlagen. Erster Fehler: ${eintraege[0].fehler}`);
    }
    return { ausgabe: eintraege, meldung: anzahl === 0 ? "Die Liste ist leer – nichts zu tun." : stand() };
  }

  /** Eine Teilausführung. Ihr Ergebnis: bei Text { ergebnis }, bei Strukturen deren Felder. */
  private async element(knoten: ArbeitsKnoten, element: StapelElement): Promise<Record<string, unknown>> {
    const { db } = this.umgebung;
    const nr = this.lauf.nr;
    const schluessel = `${knoten.id}[${element.index}]`;
    const vorher = laeufe.holeSchritt(db, nr, schluessel);
    if (vorher?.status === "fertig") return vorher.ergebnis as Record<string, unknown>;
    const durchlauf = `${element.index + 1}/${element.anzahl}`;
    laeufe.beginneSchritt(db, nr, schluessel, { knotenId: knoten.id, typ: "element", name: `${knoten.name} ${durchlauf}`, durchlauf, ebene: 1, eingabe: { element: element.wert } });
    this.umgebung.geaendert();
    try {
      const wert = await this.arbeite(knoten, this.kontext(knoten.id, schluessel, vorher), element);
      const eintrag = knoten.konfiguration.ergebnis.art === "text" ? { ergebnis: wert } : (wert as Record<string, unknown>);
      laeufe.beendeSchritt(db, nr, schluessel, { status: "fertig", ergebnis: eintrag });
      return eintrag;
    } catch (fehler) {
      const abbruch = fehler instanceof LaufAbbruch;
      const art = fehler instanceof KnotenFehler ? fehler.art : "technisch";
      if (fehler instanceof KnotenFehler && fehler.roh !== undefined) laeufe.vermerkeImSchritt(db, nr, schluessel, { roh: fehler.roh });
      const ende = abbruch || art === "abbruch" ? "abgebrochen" : "fehler";
      laeufe.beendeSchritt(db, nr, schluessel, { status: ende, meldung: (fehler as Error).message, fehlerArt: abbruch ? "abbruch" : art });
      throw fehler;
    } finally {
      this.umgebung.geaendert();
    }
  }

  private pruefeAbbruch(): void {
    const grund = this.umgebung.abbruchGrund(this.lauf.nr);
    if (grund) throw new LaufAbbruch(grund);
  }
}
