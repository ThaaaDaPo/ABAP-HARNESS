// Die Regeln des Tool-Gateways mit ihren Texten – für die Agenten-Seite und die Sperren geplanter Aufgaben.
import type { ToolRegel } from "../../../gemeinsam/typen.ts";

export const regelTexte: Record<ToolRegel, string> = {
  erlauben: "Erlauben",
  melden: "Erlauben + melden",
  freigabe: "Freigabe nötig",
  verbieten: "Verbieten",
};

/** Kurz – für „Standard (…)“, damit es in die schmale Auswahl passt */
export const regelKurz: Record<ToolRegel, string> = {
  erlauben: "Erlauben",
  melden: "Melden",
  freigabe: "Freigabe",
  verbieten: "Verbieten",
};

export const regelErklaerung: Record<ToolRegel, string> = {
  erlauben: "wird ausgeführt",
  melden: "wird ausgeführt und gemeldet",
  freigabe: "wartet als Vorschlag auf deine Freigabe",
  verbieten: "wird dem Agenten nicht angeboten und abgelehnt",
};

export const alleRegeln = Object.keys(regelTexte) as ToolRegel[];
