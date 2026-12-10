// Preise der Modelle für die Modellauswahl im Chat: AI-Credits je 1 Mio. Tokens.
// Copilot nennt die Preise je „billing batch“ (batchSize Tokens) und in einer Einheit, die es nur
// gesondert verrät (models.listTokenPriceUnits). Ohne Einheit oder Batchgröße wird nichts geraten.
import type { ModelBillingTokenPrices, ModelInfo } from "@github/copilot-sdk";
import type { ModellInfo, ModellPreise } from "../../../gemeinsam/typen.ts";

/** Einheit je Modell, wie sie models.listTokenPriceUnits liefert */
export type PreisEinheit = "ai_credits" | "nano_aiu";

type PreisAngaben = Omit<ModelBillingTokenPrices, "longContext">;

function umrechnen(angaben: PreisAngaben, batchGroesse: number, einheit: PreisEinheit): ModellPreise | null {
  const jeMillion = (preis: number | undefined) =>
    preis === undefined ? null : (preis * 1_000_000) / batchGroesse / (einheit === "nano_aiu" ? 1e9 : 1);
  const preise: ModellPreise = {
    eingabe: jeMillion(angaben.inputPrice),
    ausgabe: jeMillion(angaben.outputPrice),
    // cachePrice ist der alte Name für cacheReadPrice
    cacheLesen: jeMillion(angaben.cacheReadPrice ?? angaben.cachePrice),
    cacheSchreiben: jeMillion(angaben.cacheWritePrice),
  };
  return Object.values(preise).some((p) => p !== null) ? preise : null;
}

export function modellPreise(modell: ModelInfo, einheit: PreisEinheit | undefined): Pick<ModellInfo, "preise" | "preiseLang"> {
  const angaben = modell.billing?.tokenPrices;
  if (!angaben || !einheit || !angaben.batchSize) return { preise: null, preiseLang: null };
  return {
    preise: umrechnen(angaben, angaben.batchSize, einheit),
    // Der lange Kontext hat keine eigene Batchgröße – es gilt die des Modells
    preiseLang: angaben.longContext ? umrechnen(angaben.longContext, angaben.batchSize, einheit) : null,
  };
}
