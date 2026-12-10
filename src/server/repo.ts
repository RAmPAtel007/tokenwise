import "server-only";
import type { Submission } from "@/lib/schemas";
import type { Model, PriceChange, PricePoint } from "@/lib/types";
import { getDb } from "./db";

/** Data access. Route handlers and pages call these; nothing else touches SQL. */

export async function getAllModels(): Promise<Model[]> {
  const { rows } = await (await getDb()).execute("SELECT data FROM models ORDER BY name");
  return rows.map((r) => JSON.parse(String(r.data)) as Model);
}

export async function getModel(id: string): Promise<Model | null> {
  const { rows } = await (await getDb()).execute({ sql: "SELECT data FROM models WHERE id = ?", args: [id] });
  return rows[0] ? (JSON.parse(String(rows[0].data)) as Model) : null;
}

export interface StoredSubmission {
  id: number;
  type: Submission["type"];
  modelId: string | null;
  payload: Submission;
  status: "pending" | "accepted" | "rejected";
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export async function createSubmission(s: Submission): Promise<StoredSubmission> {
  const db = await getDb();
  const modelId = s.type === "price_change" ? s.modelId : null;
  const res = await db.execute({
    sql: "INSERT INTO submissions (type, model_id, payload) VALUES (?, ?, ?)",
    args: [s.type, modelId, JSON.stringify(s)],
  });
  return (await getSubmission(Number(res.lastInsertRowid)))!;
}

export async function getSubmission(id: number): Promise<StoredSubmission | null> {
  const { rows } = await (await getDb()).execute({ sql: "SELECT * FROM submissions WHERE id = ?", args: [id] });
  return rows[0] ? fromRow(rows[0]) : null;
}

export async function listSubmissions(limit = 50): Promise<StoredSubmission[]> {
  const { rows } = await (await getDb()).execute({ sql: "SELECT * FROM submissions ORDER BY id DESC LIMIT ?", args: [limit] });
  return rows.map(fromRow);
}

function fromRow(r: Record<string, unknown>): StoredSubmission {
  return {
    id: Number(r.id),
    type: r.type as StoredSubmission["type"],
    modelId: (r.model_id as string | null) ?? null,
    payload: JSON.parse(String(r.payload)),
    status: r.status as StoredSubmission["status"],
    createdAt: String(r.created_at),
    reviewedAt: (r.reviewed_at as string | null) ?? null,
    reviewNote: (r.review_note as string | null) ?? null,
  };
}

/* ── Price history ──────────────────────────────────────────────────────── */

export async function getPriceHistory(modelId: string): Promise<PricePoint[]> {
  const { rows } = await (await getDb()).execute({
    sql: "SELECT input_price, output_price, source, submission_id, effective_at FROM price_history WHERE model_id = ? ORDER BY effective_at, id",
    args: [modelId],
  });
  return rows.map((r) => ({
    input: Number(r.input_price),
    output: Number(r.output_price),
    source: r.source as PricePoint["source"],
    submissionId: r.submission_id == null ? null : Number(r.submission_id),
    at: String(r.effective_at),
  }));
}

/** Latest community price change per model (vs the price before it), for explorer badges. */
export async function getRecentPriceChanges(): Promise<Map<string, PriceChange>> {
  const { rows } = await (await getDb()).execute("SELECT model_id, input_price, output_price, source, effective_at FROM price_history ORDER BY model_id, effective_at, id");
  const byModel = new Map<string, { input: number; output: number; source: string; at: string }[]>();
  for (const r of rows) {
    const list = byModel.get(String(r.model_id)) ?? [];
    list.push({ input: Number(r.input_price), output: Number(r.output_price), source: String(r.source), at: String(r.effective_at) });
    byModel.set(String(r.model_id), list);
  }
  const out = new Map<string, PriceChange>();
  for (const [id, list] of byModel) {
    const last = list.at(-1)!;
    const prev = list.at(-2);
    if (!prev || last.source !== "submission") continue;
    const pct = (a: number, b: number) => (a > 0 ? Math.round(((b - a) / a) * 1000) / 10 : 0);
    out.set(id, { inputPct: pct(prev.input, last.input), outputPct: pct(prev.output, last.output), at: last.at });
  }
  return out;
}
