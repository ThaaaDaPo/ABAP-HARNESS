import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModelInfo } from "@github/copilot-sdk";
import { modellPreise } from "./modell-preise.ts";

const modell = (tokenPrices: NonNullable<ModelInfo["billing"]>["tokenPrices"]) =>
  ({ id: "m", name: "M", billing: { multiplier: 1, tokenPrices } }) as ModelInfo;

test("Preise je 1 Mio. Tokens aus Batch-Preisen, Nano-AIU in AI-Credits", () => {
  const preise = modellPreise(
    modell({ batchSize: 1000, inputPrice: 3_000_000, outputPrice: 15_000_000, cachePrice: 300_000, longContext: { inputPrice: 6_000_000 } }),
    "nano_aiu",
  );
  assert.deepEqual(preise.preise, { eingabe: 3, ausgabe: 15, cacheLesen: 0.3, cacheSchreiben: null });
  assert.deepEqual(preise.preiseLang, { eingabe: 6, ausgabe: null, cacheLesen: null, cacheSchreiben: null });
});

test("AI-Credits bleiben, cacheReadPrice geht vor dem alten cachePrice", () => {
  const { preise } = modellPreise(modell({ batchSize: 1_000_000, inputPrice: 2, cacheReadPrice: 0.2, cachePrice: 9 }), "ai_credits");
  assert.equal(preise?.eingabe, 2);
  assert.equal(preise?.cacheLesen, 0.2);
});

test("Ohne Einheit oder Batchgröße wird nichts geraten", () => {
  assert.deepEqual(modellPreise(modell({ batchSize: 1000, inputPrice: 1 }), undefined), { preise: null, preiseLang: null });
  assert.deepEqual(modellPreise(modell({ inputPrice: 1 }), "ai_credits"), { preise: null, preiseLang: null });
});
