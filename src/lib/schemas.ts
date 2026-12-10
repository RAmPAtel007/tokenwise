/**
 * Zod schemas shared by the browser and the API. The client validates as you
 * type; the server re-validates every request with the exact same rules, so
 * the two can never disagree.
 */
import { z } from "zod";
import { CAPABILITIES, SPEED_TIERS } from "./types";

export const SORT_KEYS = ["price", "context", "intelligence", "newest", "name"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

/** Split "a,b" (or repeated params already joined) into a clean array. */
const csv = <T extends z.ZodType>(item: T) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : v),
    z.array(item).max(30).optional(),
  );

/** GET /api/models query — also parsed from the page URL. */
export const modelQuerySchema = z.object({
  q: z.string().trim().max(80).optional().transform((v) => v || undefined),
  caps: csv(z.enum(CAPABILITIES)),
  providers: csv(z.string().regex(/^[a-z0-9-]+$/).max(40)),
  speed: csv(z.enum(SPEED_TIERS)),
  /** Max blended price (USD / 1M tokens, 3:1 mix) */
  maxPrice: z.coerce.number().min(0).max(1000).optional(),
  /** Min context window in tokens */
  minContext: z.coerce.number().int().min(0).max(100_000_000).optional(),
  sort: z.enum(SORT_KEYS).default("price"),
  order: z.enum(["asc", "desc"]).optional(),
});
export type ModelQuery = z.output<typeof modelQuerySchema>;

/** POST /api/estimate body */
export const estimateRequestSchema = z.object({
  inputTokens: z.number().int().min(0).max(1e12),
  outputTokens: z.number().int().min(0).max(1e12),
  cachedInputRatio: z.number().min(0).max(1).default(0),
  requiredCapabilities: z.array(z.enum(CAPABILITIES)).max(CAPABILITIES.length).default([]),
  /** Optional monthly budget in USD: enables "smartest model that fits". */
  budgetUsd: z.number().min(0).max(1e9).optional(),
  limit: z.number().int().min(1).max(100).optional(),
});
export type EstimateRequest = z.input<typeof estimateRequestSchema>;

const price = z.number({ error: "Enter a number" }).min(0, "Price can't be negative").max(1000, "That price looks too high (max $1000 / 1M)");
// Optional: an empty field is dropped rather than stored as "".
const contactEmail = z
  .union([z.literal(""), z.email("Enter a valid email")])
  .optional()
  .transform((v) => v || undefined);
const sourceUrl = z.url({ error: "Link to an official pricing or docs page", protocol: /^https?$/ });

/** POST /api/submissions body — a discriminated union on `type`. */
export const submissionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("price_change"),
    modelId: z.string().min(1, "Pick a model"),
    newInputPrice: price,
    newOutputPrice: price,
    sourceUrl,
    note: z.string().trim().max(500, "Keep it under 500 characters").optional(),
    contactEmail,
  }),
  z.object({
    type: z.literal("new_model"),
    name: z.string().trim().min(2, "Name is too short").max(80),
    provider: z.string().trim().min(2, "Provider is too short").max(60),
    inputPrice: price,
    outputPrice: price,
    contextWindow: z.number({ error: "Enter a number" }).int("Whole tokens only").min(1_000, "At least 1,000 tokens").max(100_000_000),
    capabilities: z.array(z.enum(CAPABILITIES)).max(CAPABILITIES.length).default([]),
    sourceUrl,
    note: z.string().trim().max(500, "Keep it under 500 characters").optional(),
    contactEmail,
  }),
], { error: "Choose a submission type: \"price_change\" or \"new_model\"" });
export type SubmissionInput = z.input<typeof submissionSchema>;
export type Submission = z.output<typeof submissionSchema>;

/** PATCH /api/submissions/[id] body */
export const moderationSchema = z.object({
  action: z.enum(["accept", "reject"]),
  note: z.string().trim().max(300).optional(),
});

const weight = z.number().min(0).max(5);

/** POST /api/recommend body — Smart Pick */
export const recommendRequestSchema = z.object({
  weights: z
    .object({ cost: weight, intelligence: weight, context: weight, speed: weight })
    .refine((w) => w.cost + w.intelligence + w.context + w.speed > 0, "Give at least one criterion some weight"),
  requiredCapabilities: z.array(z.enum(CAPABILITIES)).max(CAPABILITIES.length).default([]),
  workload: z.object({
    inputTokens: z.number().int().min(0).max(1e12),
    outputTokens: z.number().int().min(0).max(1e12),
    cachedInputRatio: z.number().min(0).max(1).default(0),
  }),
  limit: z.number().int().min(1).max(100).optional(),
});
export type RecommendRequest = z.input<typeof recommendRequestSchema>;

/** Flatten Zod issues into { field: message } for forms and API errors. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    out[key] ??= issue.message;
  }
  return out;
}

/** URLSearchParams / Next searchParams → flat record (repeated keys joined, empties dropped). */
export function toParamRecord(input: URLSearchParams | Record<string, string | string[] | undefined>) {
  const out: Record<string, string> = {};
  const add = (k: string, v: string) => {
    if (!v.trim()) return;
    out[k] = out[k] ? `${out[k]},${v}` : v;
  };
  if (input instanceof URLSearchParams) input.forEach((v, k) => add(k, v));
  else for (const [k, v] of Object.entries(input)) (Array.isArray(v) ? v : v ? [v] : []).forEach((x) => add(k, x));
  return out;
}

/** Lenient parse for pages: drop only invalid params instead of failing. */
export function parseModelQuery(input: URLSearchParams | Record<string, string | string[] | undefined>): ModelQuery {
  const record = toParamRecord(input);
  const first = modelQuerySchema.safeParse(record);
  if (first.success) return first.data;
  const bad = new Set(first.error.issues.map((i) => String(i.path[0])));
  return modelQuerySchema.parse(Object.fromEntries(Object.entries(record).filter(([k]) => !bad.has(k))));
}

/** Inverse of parseModelQuery: build a query string, omitting defaults. */
export function serializeModelQuery(q: Partial<ModelQuery>): string {
  const p = new URLSearchParams();
  if (q.q) p.set("q", q.q);
  if (q.caps?.length) p.set("caps", q.caps.join(","));
  if (q.providers?.length) p.set("providers", q.providers.join(","));
  if (q.speed?.length) p.set("speed", q.speed.join(","));
  if (q.maxPrice !== undefined) p.set("maxPrice", String(q.maxPrice));
  if (q.minContext) p.set("minContext", String(q.minContext));
  if (q.sort && q.sort !== "price") p.set("sort", q.sort);
  if (q.order) p.set("order", q.order);
  return p.toString();
}
