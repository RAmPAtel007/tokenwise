/**
 * Moderation, price history and budget mode — exercised through the real
 * route handlers against a fresh in-memory database for every test.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import seed from "@/data/models.seed.json";
import { GET as getModel } from "@/app/api/models/[id]/route";
import { GET as listModels } from "@/app/api/models/route";
import { POST as estimate } from "@/app/api/estimate/route";
import { PATCH as review } from "@/app/api/submissions/[id]/route";
import { POST as submit } from "@/app/api/submissions/route";
import { bestWithinBudget, rankByCost } from "@/lib/cost";
import type { Model } from "@/lib/types";
import { resetDbForTests } from "@/server/db";

const url = (p: string) => `http://localhost${p}`;
let ip = 0;
const send = (method: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(url(path), { method, headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.0.${++ip}`, ...headers }, body: JSON.stringify(body) });
const idCtx = (id: string | number) => ({ params: Promise.resolve({ id: String(id) }) });

async function createPriceReport(input = 1.5, output = 8) {
  const res = await submit(send("POST", "/api/submissions", { type: "price_change", modelId: "gpt-6.2-sol", newInputPrice: input, newOutputPrice: output, sourceUrl: "https://openai.com/api/pricing" }), undefined as never);
  return (await res.json()).data.id as number;
}

beforeEach(() => resetDbForTests());
afterEach(() => {
  delete process.env.ADMIN_TOKEN;
});

describe("PATCH /api/submissions/[id]", () => {
  it("accepting a price change updates the catalog and records history", async () => {
    const id = await createPriceReport(1.5, 8);
    const res = await review(send("PATCH", `/api/submissions/${id}`, { action: "accept", note: "Matches the pricing page" }), idCtx(id));
    const { data } = await res.json();
    expect(res.status).toBe(200);
    expect(data.submission).toMatchObject({ status: "accepted", reviewNote: "Matches the pricing page" });
    expect(data.applied).toMatchObject({ kind: "price_change", from: { input: 2, output: 10 }, to: { input: 1.5, output: 8 } });

    const model = (await (await getModel(new Request(url("/api/models/gpt-6.2-sol")), idCtx("gpt-6.2-sol"))).json()).data;
    expect(model.pricing).toMatchObject({ input: 1.5, output: 8 });
    expect(model.priceHistory.map((p: { source: string; input: number }) => [p.source, p.input])).toEqual([["seed", 2], ["submission", 1.5]]);

    // Explorer rows carry a "price cut" badge computed from history.
    const list = (await (await listModels(new Request(url("/api/models?q=gpt-6.2-sol")), undefined as never)).json()).data;
    expect(list[0].priceChange).toMatchObject({ inputPct: -25, outputPct: -20 });
  });

  it("rejecting leaves the catalog untouched", async () => {
    const id = await createPriceReport();
    const res = await review(send("PATCH", `/api/submissions/${id}`, { action: "reject" }), idCtx(id));
    expect((await res.json()).data).toMatchObject({ submission: { status: "rejected" }, applied: null });
    const model = (await (await getModel(new Request(url("/api/models/gpt-6.2-sol")), idCtx("gpt-6.2-sol"))).json()).data;
    expect(model.pricing.input).toBe(2);
    expect(model.priceHistory).toHaveLength(1);
  });

  it("refuses to review the same submission twice (409)", async () => {
    const id = await createPriceReport();
    await review(send("PATCH", `/api/submissions/${id}`, { action: "accept" }), idCtx(id));
    const again = await review(send("PATCH", `/api/submissions/${id}`, { action: "reject" }), idCtx(id));
    expect(again.status).toBe(409);
    expect((await again.json()).error.code).toBe("already_reviewed");
  });

  it("accepting a new-model suggestion adds it to the catalog", async () => {
    const res = await submit(
      send("POST", "/api/submissions", { type: "new_model", name: "Nova Pro 2", provider: "Amazon", inputPrice: 0.8, outputPrice: 3.2, contextWindow: 300_000, capabilities: ["vision", "tool_use"], sourceUrl: "https://aws.amazon.com/bedrock/pricing/" }),
      undefined as never,
    );
    const id = (await res.json()).data.id;
    const accepted = await (await review(send("PATCH", `/api/submissions/${id}`, { action: "accept" }), idCtx(id))).json();
    expect(accepted.data.applied).toEqual({ kind: "new_model", modelId: "nova-pro-2" });

    const model = (await (await getModel(new Request(url("/api/models/nova-pro-2")), idCtx("nova-pro-2"))).json()).data;
    expect(model).toMatchObject({ name: "Nova Pro 2", provider: "Amazon", capabilities: { vision: true, tool_use: true, reasoning: false } });
    const all = (await (await listModels(new Request(url("/api/models")), undefined as never)).json()).meta;
    expect(all.catalogSize).toBe(seed.models.length + 1);
  });

  it("validates the action and the id", async () => {
    expect((await review(send("PATCH", "/api/submissions/1", { action: "approve" }), idCtx(1))).status).toBe(422);
    expect((await review(send("PATCH", "/api/submissions/abc", { action: "accept" }), idCtx("abc"))).status).toBe(400);
    expect((await review(send("PATCH", "/api/submissions/999", { action: "accept" }), idCtx(999))).status).toBe(404);
  });

  it("requires the admin token when ADMIN_TOKEN is set", async () => {
    process.env.ADMIN_TOKEN = "s3cret";
    const id = await createPriceReport();
    expect((await review(send("PATCH", `/api/submissions/${id}`, { action: "accept" }), idCtx(id))).status).toBe(401);
    expect((await review(send("PATCH", `/api/submissions/${id}`, { action: "accept" }, { "x-admin-token": "wrong!" }), idCtx(id))).status).toBe(401);
    expect((await review(send("PATCH", `/api/submissions/${id}`, { action: "accept" }, { "x-admin-token": "s3cret" }), idCtx(id))).status).toBe(200);
  });
});

describe("budget mode", () => {
  const models = seed.models as Model[];
  const w = { inputTokens: 40_000_000, outputTokens: 10_000_000, cachedInputRatio: 0.3 };

  it("picks the most intelligent model that fits the budget", () => {
    const ranked = rankByCost(models, w);
    const pick = bestWithinBudget(ranked, 100)!;
    expect(pick.cost.totalUsd).toBeLessThanOrEqual(100);
    const fits = ranked.filter((r) => r.cost.totalUsd <= 100);
    expect(Math.max(...fits.map((r) => r.model.intelligenceIndex ?? -1))).toBe(pick.model.intelligenceIndex);
  });

  it("returns null when nothing fits", () => {
    expect(bestWithinBudget(rankByCost(models.filter((m) => m.pricing.input > 0), w), 0.01)).toBeNull();
  });

  it("a bigger budget never picks a less intelligent model", () => {
    const ranked = rankByCost(models, w);
    let last = -Infinity;
    for (const budget of [5, 20, 50, 100, 250, 500, 1000]) {
      const iq = bestWithinBudget(ranked, budget)?.model.intelligenceIndex ?? -1;
      expect(iq).toBeGreaterThanOrEqual(last);
      last = iq;
    }
  });

  it("is exposed through POST /api/estimate", async () => {
    const res = await estimate(send("POST", "/api/estimate", { ...w, budgetUsd: 100, requiredCapabilities: ["vision"] }), undefined as never);
    const { meta } = await res.json();
    expect(meta.budgetUsd).toBe(100);
    expect(meta.withinBudget).toBeGreaterThan(0);
    expect(meta.bestWithinBudget.totalUsd).toBeLessThanOrEqual(100);
  });
});
