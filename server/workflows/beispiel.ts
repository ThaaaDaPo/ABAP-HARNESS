// Drei Beispiel-Workflows – sie entstehen einmalig beim ersten Start und zeigen die drei Grundmuster:
//
// 1. Jira-Anforderung umsetzen:  Start → Input (Ticket) → Orchestrator (beauftragt vier Agenten) → Output
// 2. Wöchentliche Ticket-Qualitätsprüfung:  Start (Zeitplan) → Agent (Tickets ermitteln)
//    → Agent mit Stapel (jedes Ticket einzeln bewerten) → Output (Tabelle)
// 3. Diskussion zweier Modelle:  Start → Input (Thema) → Orchestrator (beauftragt GPT- und Claude-Agent) → Output
//
// Die Agenten richtet David selbst ein (E-62). Beispiel 2 nutzt den Standard-Agenten (er hat beim
// ersten Start alle MCP-Server, also auch Jira). Beispiel 1 und 3 nennen Orchestrator-Agenten mit
// sprechenden Kennungen; solange es sie nicht gibt, zeigt der Builder das als Fehler – dann einfach
// einen anderen wählen. Wen ein Orchestrator beauftragen darf, steht bei ihm auf der Agenten-Seite.
import type { WorkflowDefinition } from "../../gemeinsam/workflow/typen.ts";

const pos = (spalte: number, zeile = 0) => ({ x: spalte * 300, y: zeile * 130 });

export function jiraAnforderung(): WorkflowDefinition {
  return {
    version: 3,
    name: "Jira-Anforderung umsetzen",
    beschreibung: "Setzt die Anforderung aus einem Jira-Ticket um: planen, in ABAP entwickeln, reviewen, dokumentieren – koordiniert von einem Orchestrator.",
    aktiv: true,
    einstellungen: { creditLimit: 500, zeitlimitMinuten: 0 },
    knoten: [
      { id: "start", typ: "start", name: "Start", position: pos(0), konfiguration: { manuell: true, durchAgent: true, zeitplan: null } },
      {
        id: "input",
        typ: "input",
        name: "Ticket",
        position: pos(1),
        konfiguration: { felder: [{ name: "ticket", titel: "Ticket-ID", art: "text", pflicht: true, beschreibung: "z. B. ABAP-125" }] },
      },
      {
        id: "orchestrator",
        typ: "orchestrator",
        name: "Umsetzung koordinieren",
        position: pos(2),
        notiz:
          "Orchestrator-Agent „jira-orchestrator“ anlegen, der Projektmanager, Coding-, Review- und Dokumentationsagent beauftragen darf " +
          "(Agenten-Seite → „Darf beauftragen“) – oder hier einen anderen Orchestrator wählen.",
        konfiguration: {
          agentId: "jira-orchestrator",
          ziel:
            "Setze die Anforderung aus dem Jira-Ticket vollständig um: Anforderung klären und in Arbeitsschritte zerlegen lassen (Projektmanager), " +
            "im SAP-Entwicklungssystem umsetzen lassen (Coding-Agent), das Ergebnis prüfen lassen (Review-Agent) und dokumentieren lassen (Dokumentationsagent).",
          anforderungen:
            "Nur Objekte ändern, die für das Ticket nötig sind. Findet das Review Mängel, lass sie vom Coding-Agenten beheben und erneut prüfen. " +
            "Am Ende den Status des Tickets und offene Punkte ehrlich nennen.",
          ergebnis: {
            art: "struktur",
            felder: [
              { name: "status", titel: "Status", typ: "auswahl", werte: ["umgesetzt", "teilweise", "nicht_umgesetzt"], pflicht: true },
              { name: "zusammenfassung", titel: "Zusammenfassung", typ: "text", pflicht: true, beschreibung: "Was wurde getan, in Markdown" },
              { name: "geaenderte_objekte", titel: "Geänderte Objekte", typ: "liste", element: { typ: "text" }, pflicht: false },
              { name: "offene_punkte", titel: "Offene Punkte", typ: "liste", element: { typ: "text" }, pflicht: false },
            ],
          },
          stapel: null,
        },
      },
      {
        id: "output",
        typ: "output",
        name: "Bericht",
        position: pos(3),
        konfiguration: { quelle: "orchestrator", feld: "", darstellung: "markdown", spalten: [], dateiname: "bericht", dateiformat: "md" },
      },
    ],
    kanten: [
      { id: "v1", von: "start", nach: "input" },
      { id: "v2", von: "input", nach: "orchestrator" },
      { id: "v3", von: "orchestrator", nach: "output" },
    ],
  };
}

export function ticketQualitaet(): WorkflowDefinition {
  return {
    version: 3,
    name: "Wöchentliche Jira-Ticket-Qualitätsprüfung",
    beschreibung: "Ermittelt die offenen Jira-Tickets, bewertet jedes einzeln mit einer Ampel und liefert einen tabellarischen Qualitätsbericht.",
    aktiv: true,
    einstellungen: { creditLimit: 500, zeitlimitMinuten: 0 },
    knoten: [
      { id: "start", typ: "start", name: "Start", position: pos(0), konfiguration: { manuell: true, durchAgent: true, zeitplan: { art: "uhrzeit", uhrzeit: "07:00", wochentage: [1] } } },
      {
        id: "ermitteln",
        typ: "agent",
        name: "Tickets ermitteln",
        position: pos(1),
        konfiguration: {
          agentId: "standard",
          aufgabe: "Ermittle alle offenen Jira-Tickets (Status „Offen“) mit Schlüssel, Titel und Beschreibung. Ändere nichts an den Tickets.",
          ergebnis: {
            art: "struktur",
            felder: [
              {
                name: "tickets",
                titel: "Tickets",
                typ: "liste",
                pflicht: true,
                element: {
                  typ: "objekt",
                  felder: [
                    { name: "schluessel", titel: "Schlüssel", typ: "text", pflicht: true },
                    { name: "titel", titel: "Titel", typ: "text", pflicht: true },
                    { name: "beschreibung", titel: "Beschreibung", typ: "text", pflicht: false },
                  ],
                },
              },
            ],
          },
          stapel: null,
        },
      },
      {
        id: "bewerten",
        typ: "agent",
        name: "Ticket bewerten",
        position: pos(2),
        konfiguration: {
          agentId: "standard",
          aufgabe:
            "Bewerte die Qualität dieses Jira-Tickets als Grundlage für eine ABAP-Entwicklung: Ist klar, was zu tun ist, welche Objekte betroffen " +
            "sind und woran man erkennt, dass es fertig ist (Akzeptanzkriterien)? grün = umsetzbar, gelb = Rückfragen nötig, rot = so nicht umsetzbar.",
          ergebnis: {
            art: "struktur",
            felder: [
              { name: "ticket", titel: "Ticket", typ: "text", pflicht: true, beschreibung: "Schlüssel des Tickets" },
              { name: "bewertung", titel: "Bewertung", typ: "auswahl", werte: ["gruen", "gelb", "rot"], pflicht: true },
              { name: "begruendung", titel: "Begründung", typ: "text", pflicht: true },
              { name: "offene_fragen", titel: "Offene Fragen", typ: "liste", element: { typ: "text" }, pflicht: false },
            ],
          },
          stapel: { quelle: "ermitteln", feld: "tickets", parallel: 3 },
        },
      },
      {
        id: "bericht",
        typ: "output",
        name: "Qualitätsbericht",
        position: pos(3),
        konfiguration: { quelle: "bewerten", feld: "", darstellung: "tabelle", spalten: ["ticket", "bewertung", "begruendung", "offene_fragen", "fehler"], dateiname: "qualitaetsbericht", dateiformat: "csv" },
      },
    ],
    kanten: [
      { id: "v1", von: "start", nach: "ermitteln" },
      { id: "v2", von: "ermitteln", nach: "bewerten" },
      { id: "v3", von: "bewerten", nach: "bericht" },
    ],
  };
}

export function modellDiskussion(): WorkflowDefinition {
  return {
    version: 3,
    name: "Diskussion zwischen KI-Modellen",
    beschreibung: "Zwei Agenten mit unterschiedlichen Modellen diskutieren ein Thema, kritisieren und verbessern gegenseitig ihre Antworten.",
    aktiv: true,
    einstellungen: { creditLimit: 300, zeitlimitMinuten: 0 },
    knoten: [
      { id: "start", typ: "start", name: "Start", position: pos(0), konfiguration: { manuell: true, durchAgent: false, zeitplan: null } },
      {
        id: "input",
        typ: "input",
        name: "Thema",
        position: pos(1),
        konfiguration: { felder: [{ name: "thema", titel: "Thema oder Frage", art: "langtext", pflicht: true }] },
      },
      {
        id: "diskussion",
        typ: "orchestrator",
        name: "Diskussion leiten",
        position: pos(2),
        notiz:
          "Zwei Agenten anlegen, die sich nur im Standardmodell unterscheiden (z. B. ein GPT- und ein Claude-Modell), und einen " +
          "Orchestrator-Agenten „diskussionsleitung“, der beide beauftragen darf (höchstens 8 Aufträge).",
        konfiguration: {
          agentId: "diskussionsleitung",
          ziel:
            "Leite eine Diskussion zum Thema: Lass beide Agenten zuerst unabhängig antworten. Gib dann jedem die Antwort des anderen zur Kritik und " +
            "Verbesserung. Wiederhole das, bis die Antworten sich nicht mehr wesentlich verbessern, höchstens drei Runden.",
          anforderungen: "Unterschiede und Einigkeit klar herausarbeiten. Nichts erfinden, was keiner der Agenten gesagt hat.",
          ergebnis: { art: "text" },
          stapel: null,
        },
      },
      {
        id: "output",
        typ: "output",
        name: "Ergebnis der Diskussion",
        position: pos(3),
        konfiguration: { quelle: "diskussion", feld: "", darstellung: "markdown", spalten: [], dateiname: "diskussion", dateiformat: "md" },
      },
    ],
    kanten: [
      { id: "v1", von: "start", nach: "input" },
      { id: "v2", von: "input", nach: "diskussion" },
      { id: "v3", von: "diskussion", nach: "output" },
    ],
  };
}

export const beispiele = (): { id: string; definition: WorkflowDefinition }[] => [
  { id: "jira-anforderung-umsetzen", definition: jiraAnforderung() },
  { id: "jira-ticket-qualitaetspruefung", definition: ticketQualitaet() },
  { id: "modell-diskussion", definition: modellDiskussion() },
];
