import { describe, expect, it } from "vitest";
import { blendedPrice, estimateMonthlyCost, rankByCost, tokenCostMicros, usdToMicros } from "@/lib/cost";
import seed from "@/data/models.seed.json";
import type { Model } from "@/lib/types";

const models = seed.models as Model[];
const model = (input: number, output: number, cachedInput: number | null = null) =>
  ({ pricing: { input, output, cachedInput } }) as Pick<Model, "pricing">;

describe("cost precision", () => {
  it("avoids floating-point drift (0.1 + 0.2 problem)", () => {
    // 1M tokens at $0.1 plus 1M at $0.2 is exactly $0.30 — naive float math gives 0.30000000000000004.
    const c = estimateMonthlyCost(model(0.1, 0.2), { inputTokens: 1_000_000, outputTokens: 1_000_000 });
    expect(c.totalUsd).toBe(0.3);
  });

  it("stays exact at billions of tokens, where tokens × micro-price would overflow 2^53", () => {
    const c = estimateMonthlyCost(model(40, 40), { inputTokens: 9_000_000_000, outputTokens: 1_000_000_000 });
    expect(c.totalUsd).toBe(400_000);
    expect(Number.isSafeInteger(Number(tokenCostMicros(9_000_000_000, 40)))).toBe(true);
  });

  it("rounds each line item half-up to the micro-dollar", () => {
    expect(tokenCostMicros(1, 0.5)).toBe(1n); // 0.5 µ$ → 1 µ$
    expect(tokenCostMicros(1, 0.4)).toBe(0n); // 0.4 µ$ → 0 µ$
    expect(tokenCostMicros(333_333, 3)).toBe(999_999n);
  });

  it("converts prices with up to 6 decimals exactly", () => {
    expect(usdToMicros(1.1952)).toBe(1_195_200n);
    expect(usdToMicros(0.0028)).toBe(2_800n);
  });

  it("rejects negative or non-finite token counts", () => {
    expect(() => tokenCostMicros(-1, 1)).toThrow(RangeError);
    expect(() => tokenCostMicros(Number.NaN, 1)).toThrow(RangeError);
  });
});

describe("prompt caching", () => {
  it("bills the cached share at the cached rate", () => {
    const c = estimateMonthlyCost(model(2, 10, 0.1), { inputTokens: 10_000_000, outputTokens: 1_000_000, cachedInputRatio: 0.5 });
    expect(c.inputUsd).toBe(10); // 5M fresh × $2
    expect(c.cachedInputUsd).toBe(0.5); // 5M cached × $0.10
    expect(c.outputUsd).toBe(10); // 1M × $10
    expect(c.totalUsd).toBe(20.5);
  });

  it("ignores the cache ratio when the provider publishes no cached price", () => {
    const c = estimateMonthlyCost(model(2, 10, null), { inputTokens: 10_000_000, outputTokens: 0, cachedInputRatio: 0.9 });
    expect(c.cachedInputUsd).toBe(0);
    expect(c.inputUsd).toBe(20);
  });

  it("clamps the ratio into 0–1", () => {
    const c = estimateMonthlyCost(model(2, 10, 0.1), { inputTokens: 1_000_000, outputTokens: 0, cachedInputRatio: 7 });
    expect(c.inputUsd).toBe(0);
    expect(c.cachedInputUsd).toBe(0.1);
  });
});

describe("blendedPrice", () => {
  it("weights input 3:1 against output", () => {
    expect(blendedPrice(model(2, 10))).toBe(4); // (3×2 + 10) / 4
    expect(blendedPrice(model(0.1, 0.2))).toBe(0.125);
  });
});

describe("rankByCost", () => {
  const w = { inputTokens: 40_000_000, outputTokens: 10_000_000, cachedInputRatio: 0.3 };

  it("ranks cheapest first with consecutive ranks", () => {
    const ranked = rankByCost(models, w);
    expect(ranked).toHaveLength(models.length);
    ranked.forEach((r, i) => {
      expect(r.rank).toBe(i + 1);
      if (i > 0) expect(r.cost.totalUsd).toBeGreaterThanOrEqual(ranked[i - 1].cost.totalUsd);
    });
  });

  it("excludes models missing a required capability", () => {
    const ranked = rankByCost(models, w, ["vision", "open_weights"]);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked.every((r) => r.model.capabilities.vision && r.model.capabilities.open_weights)).toBe(true);
  });

  it("reports multiples relative to the cheapest paid model", () => {
    const ranked = rankByCost(models, w).filter((r) => r.cost.totalUsd > 0);
    expect(ranked[0].multipleOfCheapest).toBe(1);
    expect(ranked.at(-1)!.multipleOfCheapest!).toBeGreaterThan(10);
  });
});
