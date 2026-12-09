/**
 * API tests: call the real Next.js route handlers with Request objects,
 * backed by a fresh in-memory SQLite database (TOKENWISE_DB=:memory:).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { GET as getModel } from "@/app/api/models/[id]/route";
import { GET as listModels } from "@/app/api/models/route";
import { POST as estimate } from "@/app/api/estimate/route";
import { GET as listSubmissions, POST as submit } from "@/app/api/submissions/route";
import { resetDbForTests } from "@/server/db";

const url = (path: string) => `http://localhost${path}`;
const post = (path: string, body: unknown, ip = "1.1.1.1") =>
  new Request(url(path), { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => resetDbForTests());

describe("GET /api/models", () => {
  it("returns the seeded catalog with metadata", async () => {
    const res = await listModels(new Request(url("/api/models")), undefined as never);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.length).toBeGreaterThanOrEqual(20);
    expect(body.meta.total).toBe(body.data.length);
    expect(body.data[0]).toHaveProperty("blendedPrice");
  });

  it("applies server-side filters", async () => {
    const res = await listModels(new Request(url("/api/models?caps=reasoning,vision&maxPrice=1&sort=intelligence")), undefined as never);
    const { data } = await res.json();
    expect(data.every((m: { blendedPrice: number; capabilities: Record<string, boolean> }) => m.blendedPrice <= 1 && m.capabilities.vision)).toBe(true);
  });

  it("rejects an invalid query with 422 and field errors", async () => {
    const res = await listModels(new Request(url("/api/models?sort=bogus")), undefined as never);
    expect(res.status).toBe(422);
    expect((await res.json()).error.fields.sort).toBeTruthy();
  });
});

describe("GET /api/models/[id]", () => {
  it("returns full specs plus preset costs", async () => {
    const res = await getModel(new Request(url("/api/models/claude-sonnet-5-5")), params("claude-sonnet-5-5"));
    const { data } = await res.json();
    expect(data.name).toBe("Claude Sonnet 5.5");
    expect(data.presetCosts).toHaveLength(5);
  });

  it("404s for an unknown model", async () => {
    const res = await getModel(new Request(url("/api/models/nope")), params("nope"));
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("not_found");
  });
});

describe("POST /api/estimate", () => {
  it("ranks qualifying models cheapest first", async () => {
    const res = await estimate(post("/api/estimate", { inputTokens: 1_000_000, outputTokens: 1_000_000, requiredCapabilities: ["vision"], limit: 5 }), undefined as never);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toHaveLength(5);
    expect(body.data[0].totalUsd).toBeLessThanOrEqual(body.data[4].totalUsd);
    expect(body.meta.qualifying).toBeGreaterThan(5);
  });

  it("validates the body", async () => {
    const res = await estimate(post("/api/estimate", { inputTokens: -1, outputTokens: "lots" }), undefined as never);
    const body = await res.json();
    expect(res.status).toBe(422);
    expect(Object.keys(body.error.fields)).toEqual(expect.arrayContaining(["inputTokens", "outputTokens"]));
  });

  it("requires a JSON content type", async () => {
    const res = await estimate(new Request(url("/api/estimate"), { method: "POST", body: "x" }), undefined as never);
    expect(res.status).toBe(415);
  });
});

describe("POST /api/submissions", () => {
  const priceChange = { type: "price_change", modelId: "gpt-6.2-sol", newInputPrice: 1.75, newOutputPrice: 9, sourceUrl: "https://openai.com/api/pricing" };

  it("persists a valid price change and returns the diff", async () => {
    const res = await submit(post("/api/submissions", priceChange, "2.2.2.2"), undefined as never);
    const { data } = await res.json();
    expect(res.status).toBe(201);
    expect(data).toMatchObject({ id: 1, status: "pending", diff: { inputPrice: { from: 2, to: 1.75 } } });

    const list = await (await listSubmissions(new Request(url("/api/submissions")), undefined as never)).json();
    expect(list.data).toHaveLength(1);
    expect(list.data[0].payload.newInputPrice).toBe(1.75);
  });

  it("returns field-level errors for invalid input", async () => {
    const res = await submit(post("/api/submissions", { ...priceChange, newInputPrice: -5, sourceUrl: "nope" }, "3.3.3.3"), undefined as never);
    const { error } = await res.json();
    expect(res.status).toBe(422);
    expect(error.fields).toMatchObject({ newInputPrice: "Price can't be negative", sourceUrl: expect.any(String) });
  });

  it("rejects a price report that matches current prices", async () => {
    const res = await submit(post("/api/submissions", { ...priceChange, newInputPrice: 2, newOutputPrice: 10 }, "4.4.4.4"), undefined as never);
    expect(res.status).toBe(422);
  });

  it("rejects an unknown model id", async () => {
    const res = await submit(post("/api/submissions", { ...priceChange, modelId: "made-up" }, "5.5.5.5"), undefined as never);
    expect((await res.json()).error.fields.modelId).toBe("Unknown model");
  });

  it("validates new-model suggestions, including duplicates", async () => {
    const base = { type: "new_model", name: "Nova Pro 2", provider: "Amazon", inputPrice: 0.8, outputPrice: 3.2, contextWindow: 300_000, capabilities: ["vision"], sourceUrl: "https://aws.amazon.com/bedrock/pricing/" };
    expect((await submit(post("/api/submissions", base, "6.6.6.6"), undefined as never)).status).toBe(201);
    const dupe = await submit(post("/api/submissions", { ...base, name: "Claude Sonnet 5.5" }, "6.6.6.6"), undefined as never);
    expect((await dupe.json()).error.fields.name).toMatch(/already/);
    const bad = await submit(post("/api/submissions", { ...base, contextWindow: 12.5 }, "6.6.6.6"), undefined as never);
    expect((await bad.json()).error.fields.contextWindow).toBeTruthy();
  });

  it("rate-limits bursts from one client", async () => {
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await submit(post("/api/submissions", { type: "x" }, "9.9.9.9"), undefined as never)).status;
    expect(last).toBe(429);
  });
});
