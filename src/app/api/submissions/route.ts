import { submissionSchema } from "@/lib/schemas";
import { ApiError, json, rateLimit, readJson, route, validate } from "@/server/http";
import { createSubmission, getAllModels, getModel, listSubmissions } from "@/server/repo";

/** GET /api/submissions — latest community submissions (newest first). */
export const GET = route(async () => json(await listSubmissions(50)));

/**
 * POST /api/submissions — suggest a new model or report a price change.
 * Validated with the same Zod schema the form uses, then persisted to SQLite.
 */
export const POST = route(async (req) => {
  rateLimit(req, { limit: 10, windowMs: 60_000 });
  const body = validate(submissionSchema, await readJson(req), "submission");

  // Business rules that need the database (shape is already validated).
  let diff: Record<string, { from: number | null; to: number }> | undefined;
  if (body.type === "price_change") {
    const model = await getModel(body.modelId);
    if (!model) throw new ApiError(422, "validation_error", "Invalid submission.", { modelId: "Unknown model" });
    if (model.pricing.input === body.newInputPrice && model.pricing.output === body.newOutputPrice) {
      throw new ApiError(422, "validation_error", "Invalid submission.", { newInputPrice: "These match the current prices" });
    }
    diff = {
      inputPrice: { from: model.pricing.input, to: body.newInputPrice },
      outputPrice: { from: model.pricing.output, to: body.newOutputPrice },
    };
  } else {
    const exists = (await getAllModels()).some((m) => m.name.toLowerCase() === body.name.toLowerCase());
    if (exists) throw new ApiError(422, "validation_error", "Invalid submission.", { name: "This model is already in the catalog" });
  }

  const saved = await createSubmission(body);
  return json({ ...saved, diff }, { status: 201 });
});
