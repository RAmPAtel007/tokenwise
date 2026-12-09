import { describe, expect, it } from "vitest";
import seed from "@/data/models.seed.json";
import { providerFacets, queryModels } from "@/lib/filter";
import { parseModelQuery, serializeModelQuery } from "@/lib/schemas";
import type { Model } from "@/lib/types";

const models = seed.models as Model[];
const run = (params: Record<string, string>) => queryModels(models, parseModelQuery(params));

describe("queryModels", () => {
  it("returns the whole catalog, cheapest first, by default", () => {
    const { items, total, catalogSize } = run({});
    expect(total).toBe(models.length);
    expect(catalogSize).toBe(models.length);
    for (let i = 1; i < items.length; i++) expect(items[i].blendedPrice).toBeGreaterThanOrEqual(items[i - 1].blendedPrice);
  });

  it("requires ALL selected capabilities", () => {
    const { items } = run({ caps: "vision,open_weights" });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((m) => m.capabilities.vision && m.capabilities.open_weights)).toBe(true);
  });

  it("filters by max blended price and min context together", () => {
    const { items } = run({ maxPrice: "1", minContext: "1000000" });
    expect(items.every((m) => m.blendedPrice <= 1 && m.contextWindow >= 1_000_000)).toBe(true);
  });

  it("matches every search word across name, provider and description", () => {
    expect(run({ q: "claude" }).items.every((m) => m.provider === "Anthropic")).toBe(true);
    expect(run({ q: "anthropic haiku" }).items.map((m) => m.id)).toEqual(["claude-haiku-5-5"]);
    expect(run({ q: "zzz-not-a-model" }).total).toBe(0);
  });

  it("filters by provider and speed tier", () => {
    const { items } = run({ providers: "openai,google", speed: "fast" });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((m) => ["openai", "google"].includes(m.providerId) && m.speedTier === "fast")).toBe(true);
  });

  it("sorts by intelligence descending and sinks unbenchmarked models", () => {
    const { items } = run({ sort: "intelligence" });
    const scored = items.filter((m) => m.intelligenceIndex !== null);
    for (let i = 1; i < scored.length; i++) expect(scored[i].intelligenceIndex!).toBeLessThanOrEqual(scored[i - 1].intelligenceIndex!);
    expect(items.slice(scored.length).every((m) => m.intelligenceIndex === null)).toBe(true);
  });

  it("honours an explicit order override", () => {
    const { items } = run({ sort: "context", order: "asc" });
    expect(items[0].contextWindow).toBe(Math.min(...models.map((m) => m.contextWindow)));
  });
});

describe("URL query parsing", () => {
  it("drops only invalid params instead of failing the whole page", () => {
    const q = parseModelQuery({ caps: "vision", sort: "bogus", maxPrice: "-3" });
    expect(q).toMatchObject({ caps: ["vision"], sort: "price" });
    expect(q.maxPrice).toBeUndefined();
  });

  it("round-trips through serializeModelQuery without default noise", () => {
    const q = parseModelQuery({ caps: "reasoning,vision", maxPrice: "2", sort: "price" });
    expect(serializeModelQuery(q)).toBe("caps=reasoning%2Cvision&maxPrice=2");
    expect(serializeModelQuery(parseModelQuery({}))).toBe("");
  });
});

describe("providerFacets", () => {
  it("counts models per provider, largest first", () => {
    const f = providerFacets(models);
    expect(f.reduce((s, p) => s + p.count, 0)).toBe(models.length);
    expect(f[0].count).toBeGreaterThanOrEqual(f.at(-1)!.count);
  });
});
