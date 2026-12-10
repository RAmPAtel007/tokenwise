/**
 * Smart Pick (weighted decision matrix) and Traffic Router (split-traffic
 * cost model): pure-function tests plus their API endpoints.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { POST as recommend } from "@/app/api/recommend/route";
import { POST as routeApi } from "@/app/api/route/route";
import seed from "@/data/models.seed.json";
import { estimateMonthlyCost, WORKLOAD_PRESETS } from "@/lib/cost";
import { defaultTiers, rebalance, simulateRouting } from "@/lib/router";
import { CRITERIA, smartPick, type Weights } from "@/lib/smart-pick";
import type { Model } from "@/lib/types";
import { resetDbForTests } from "@/server/db";

const models = seed.models as Model[];
const chatbot = WORKLOAD_PRESETS.find((p) => p.id === "chatbot")!;
const workload = { inputTokens: chatbot.inputTokens, outputTokens: chatbot.outputTokens, cachedInputRatio: chatbot.cachedInputRatio };
const only = (c: keyof Weights): Weights => ({ cost: 0, intelligence: 0, context: 0, speed: 0, [c]: 5 });
const post = (path: string, body: unknown) =>
  new Request(`http://localhost${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe("smartPick", () => {
  it("with only cost weighted, ranks by monthly cost (cheapest first)", () => {
    const { results } = smartPick(models, { weights: only("cost"), workload });
    const costs = results.map((r) => r.monthlyCostUsd);
    expect(costs).toEqual([...costs].sort((a, b) => a - b));
    expect(results[0].score).toBe(100);
  });

  it("with only intelligence weighted, the top model has the highest index", () => {
    const { results } = smartPick(models, { weights: only("intelligence"), workload });
    const best = Math.max(...models.map((m) => m.intelligenceIndex ?? 0));
    expect(results[0].model.intelligenceIndex).toBe(best);
    expect(results[0].score).toBe(100);
  });

  it("scores are 0–100 and contributions add up to the score", () => {
    const { results } = smartPick(models, { weights: { cost: 3, intelligence: 4, context: 1, speed: 2 }, workload });
    for (const r of results) {
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(100);
      const sum = CRITERIA.reduce((s, c) => s + r.contributions[c], 0);
      expect(Math.abs(sum - r.score)).toBeLessThan(0.3); // per-part rounding
      expect(r.reasons.length).toBeGreaterThan(0);
    }
    expect(results.map((r) => r.rank)).toEqual(results.map((_, i) => i + 1));
  });

  it("must-haves are hard filters and exclusions say what is missing", () => {
    const { results, excluded } = smartPick(models, { weights: only("cost"), workload, required: ["vision", "reasoning"] });
    expect(results.every((r) => r.model.capabilities.vision && r.model.capabilities.reasoning)).toBe(true);
    expect(results.length + excluded.length).toBe(models.length);
    expect(excluded.every((e) => e.missing.length > 0)).toBe(true);
  });

  it("scaling all weights equally does not change the ranking", () => {
    const a = smartPick(models, { weights: { cost: 1, intelligence: 2, context: 1, speed: 1 }, workload }).results.map((r) => r.model.id);
    const b = smartPick(models, { weights: { cost: 2, intelligence: 4, context: 2, speed: 2 }, workload }).results.map((r) => r.model.id);
    expect(a).toEqual(b);
  });
});

describe("simulateRouting", () => {
  const [cheap, strong] = defaultTiers(models, [80, 20]);

  it("bill equals the sum of the share-scaled tiers", () => {
    const r = simulateRouting(models, workload, [cheap, strong]);
    const byId = (id: string) => models.find((m) => m.id === id)!;
    const expected =
      estimateMonthlyCost(byId(cheap.modelId), { ...workload, inputTokens: workload.inputTokens * 0.8, outputTokens: workload.outputTokens * 0.8 }).totalUsd +
      estimateMonthlyCost(byId(strong.modelId), { ...workload, inputTokens: workload.inputTokens * 0.2, outputTokens: workload.outputTokens * 0.2 }).totalUsd;
    expect(r.totalUsd).toBeCloseTo(expected, 4);
    expect(r.tiers.reduce((s, t) => s + t.costShare, 0)).toBeCloseTo(100, 0);
  });

  it("compares against sending everything to the strongest tier", () => {
    const r = simulateRouting(models, workload, [cheap, strong]);
    expect(r.baseline.model.id).toBe(strong.modelId);
    expect(r.savingsUsd).toBeGreaterThan(0);
    expect(r.savingsPct).toBeGreaterThan(0);
    expect(r.blendedIntelligence).toBeLessThan(r.baseline.intelligence!);
  });

  it("100% on one model costs exactly the plain estimate (no savings)", () => {
    const r = simulateRouting(models, workload, [{ modelId: strong.modelId, share: 100 }]);
    expect(r.savingsUsd).toBe(0);
    expect(r.totalUsd).toBeCloseTo(estimateMonthlyCost(models.find((m) => m.id === strong.modelId)!, workload).totalUsd, 6);
  });

  it("rejects shares that do not add to 100 and duplicate models", () => {
    expect(() => simulateRouting(models, workload, [{ ...cheap, share: 50 }, { ...strong, share: 20 }])).toThrow(/100%/);
    expect(() => simulateRouting(models, workload, [{ ...cheap, share: 50 }, { ...cheap, share: 50 }])).toThrow(/different model/);
  });

  it("rebalance keeps integer shares summing to 100", () => {
    for (const [shares, i, v] of [[[60, 30, 10], 0, 59], [[80, 20], 1, 95], [[100, 0], 1, 10], [[34, 33, 33], 2, 0]] as const) {
      const next = rebalance([...shares], i, v);
      expect(next[i]).toBe(v);
      expect(next.reduce((a, b) => a + b, 0)).toBe(100);
      expect(next.every((n) => Number.isInteger(n) && n >= 0)).toBe(true);
    }
  });
});

describe("POST /api/recommend and /api/route", () => {
  beforeEach(() => resetDbForTests());

  it("recommend returns ranked, explained results", async () => {
    const res = await recommend(post("/api/recommend", { weights: { cost: 3, intelligence: 3, context: 2, speed: 2 }, requiredCapabilities: ["tool_use"], workload, limit: 5 }), undefined as never);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toHaveLength(5);
    expect(body.data[0]).toMatchObject({ rank: 1, reasons: expect.any(Array), contributions: expect.any(Object) });
    expect(body.meta.excluded.every((e: { missing: string[] }) => e.missing.includes("tool_use"))).toBe(true);
  });

  it("recommend rejects all-zero weights with 422", async () => {
    const res = await recommend(post("/api/recommend", { weights: { cost: 0, intelligence: 0, context: 0, speed: 0 }, workload }), undefined as never);
    expect(res.status).toBe(422);
  });

  it("route prices a plan and validates it", async () => {
    const ok = await routeApi(post("/api/route", { tiers: [cheap(), strong()], workload }), undefined as never);
    const body = await ok.json();
    expect(ok.status).toBe(200);
    expect(body.data.savingsUsd).toBeGreaterThan(0);
    expect(body.data.tiers).toHaveLength(2);

    const bad = await routeApi(post("/api/route", { tiers: [{ ...cheap(), share: 70 }, strong()], workload }), undefined as never);
    expect(bad.status).toBe(422);
    const missing = await routeApi(post("/api/route", { tiers: [{ modelId: "nope", share: 100 }], workload }), undefined as never);
    expect(missing.status).toBe(404);
  });

  function cheap() { return defaultTiers(models, [80, 20])[0]; }
  function strong() { return defaultTiers(models, [80, 20])[1]; }
});
