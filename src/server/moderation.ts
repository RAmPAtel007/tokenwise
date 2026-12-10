import "server-only";
import { timingSafeEqual } from "node:crypto";
import type { Submission } from "@/lib/schemas";
import type { Model } from "@/lib/types";
import { getDb, storageMode } from "./db";
import { ApiError } from "./http";
import { getSubmission, type StoredSubmission } from "./repo";

/**
 * Moderation without user accounts (the brief rules out login systems):
 * - ADMIN_TOKEN set      → requests must send it in `x-admin-token`.
 * - ADMIN_TOKEN unset    → allowed for local, test and demo storage (all
 *                          disposable), refused for persistent Turso data.
 */
export function moderationPolicy(): { enabled: boolean; requiresToken: boolean } {
  if (process.env.ADMIN_TOKEN) return { enabled: true, requiresToken: true };
  return { enabled: storageMode() !== "turso", requiresToken: false };
}

export function assertCanModerate(req: Request) {
  const policy = moderationPolicy();
  if (!policy.enabled) {
    throw new ApiError(503, "moderation_disabled", "Moderation is disabled. Set ADMIN_TOKEN on the server to enable it.");
  }
  if (!policy.requiresToken) return;
  const sent = Buffer.from(req.headers.get("x-admin-token") ?? "");
  const expected = Buffer.from(process.env.ADMIN_TOKEN!);
  if (sent.length !== expected.length || !timingSafeEqual(sent, expected)) {
    throw new ApiError(401, "unauthorized", "Missing or invalid admin token.");
  }
}

export interface ModerationResult {
  submission: StoredSubmission;
  /** What changed in the catalog, if anything. */
  applied: { kind: "price_change"; modelId: string; from: Model["pricing"]; to: Model["pricing"] } | { kind: "new_model"; modelId: string } | null;
}

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/** Build a catalog entry from an accepted "new model" suggestion. */
export function modelFromSuggestion(s: Extract<Submission, { type: "new_model" }>, id: string): Model {
  return {
    id,
    name: s.name,
    provider: s.provider,
    providerId: slugify(s.provider),
    description: s.note ?? null,
    releaseDate: null,
    knowledgeCutoff: null,
    pricing: { input: s.inputPrice, output: s.outputPrice, cachedInput: null },
    contextWindow: s.contextWindow,
    maxOutputTokens: null,
    speedTier: "balanced",
    capabilities: {
      reasoning: s.capabilities.includes("reasoning"),
      vision: s.capabilities.includes("vision"),
      tool_use: s.capabilities.includes("tool_use"),
      structured_output: s.capabilities.includes("structured_output"),
      open_weights: s.capabilities.includes("open_weights"),
    },
    modalities: { input: s.capabilities.includes("vision") ? ["text", "image"] : ["text"], output: ["text"] },
    intelligenceIndex: null,
    providerCount: 1,
  };
}

/**
 * Accept or reject a pending submission. Runs in one write transaction:
 * the status check, the catalog update and the price-history row all
 * commit together, so a submission can never be applied twice.
 */
export async function moderate(id: number, action: "accept" | "reject", note?: string): Promise<ModerationResult> {
  const db = await getDb();
  const tx = await db.transaction("write");
  try {
    const { rows } = await tx.execute({ sql: "SELECT * FROM submissions WHERE id = ?", args: [id] });
    const row = rows[0];
    if (!row) throw new ApiError(404, "not_found", `No submission #${id}.`);
    if (row.status !== "pending") throw new ApiError(409, "already_reviewed", `Submission #${id} was already ${row.status}.`);

    const now = new Date().toISOString();
    const payload = JSON.parse(String(row.payload)) as Submission;
    let applied: ModerationResult["applied"] = null;

    if (action === "accept" && payload.type === "price_change") {
      const m = await tx.execute({ sql: "SELECT data FROM models WHERE id = ?", args: [payload.modelId] });
      if (!m.rows[0]) throw new ApiError(409, "model_missing", "The model in this report no longer exists.");
      const model = JSON.parse(String(m.rows[0].data)) as Model;
      const to = { ...model.pricing, input: payload.newInputPrice, output: payload.newOutputPrice };
      const updated: Model = { ...model, pricing: to };
      await tx.execute({
        sql: "UPDATE models SET input_price = ?, output_price = ?, data = ? WHERE id = ?",
        args: [to.input, to.output, JSON.stringify(updated), model.id],
      });
      await tx.execute({
        sql: "INSERT INTO price_history (model_id, input_price, output_price, source, submission_id, effective_at) VALUES (?, ?, ?, 'submission', ?, ?)",
        args: [model.id, to.input, to.output, id, now],
      });
      applied = { kind: "price_change", modelId: model.id, from: model.pricing, to };
    }

    if (action === "accept" && payload.type === "new_model") {
      let modelId = slugify(payload.name) || `model-${id}`;
      const clash = await tx.execute({ sql: "SELECT 1 FROM models WHERE id = ? OR lower(name) = lower(?)", args: [modelId, payload.name] });
      if (clash.rows.length) throw new ApiError(409, "duplicate_model", `“${payload.name}” is already in the catalog.`);
      const model = modelFromSuggestion(payload, modelId);
      modelId = model.id;
      await tx.execute({
        sql: `INSERT INTO models (id, name, provider_id, input_price, output_price, context_window, speed_tier, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [model.id, model.name, model.providerId, model.pricing.input, model.pricing.output, model.contextWindow, model.speedTier, JSON.stringify(model)],
      });
      await tx.execute({
        sql: "INSERT INTO price_history (model_id, input_price, output_price, source, submission_id, effective_at) VALUES (?, ?, ?, 'submission', ?, ?)",
        args: [model.id, model.pricing.input, model.pricing.output, id, now],
      });
      applied = { kind: "new_model", modelId };
    }

    await tx.execute({
      sql: "UPDATE submissions SET status = ?, reviewed_at = ?, review_note = ? WHERE id = ? AND status = 'pending'",
      args: [action === "accept" ? "accepted" : "rejected", now, note ?? null, id],
    });
    await tx.commit();
    return { submission: (await getSubmission(id))!, applied };
  } catch (err) {
    await tx.rollback().catch(() => {});
    throw err;
  } finally {
    tx.close();
  }
}
