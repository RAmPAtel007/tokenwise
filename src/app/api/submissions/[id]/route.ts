import { moderationSchema } from "@/lib/schemas";
import { ApiError, json, readJson, route, validate } from "@/server/http";
import { assertCanModerate, moderate } from "@/server/moderation";

/**
 * PATCH /api/submissions/{id}  { action: "accept" | "reject", note? }
 * Accepting a price change updates the catalog and writes a price-history
 * row; accepting a new model adds it to the catalog. All in one transaction.
 */
export const PATCH = route(async (req, ctx: RouteContext<"/api/submissions/[id]">) => {
  assertCanModerate(req);
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) throw new ApiError(400, "invalid_id", "Submission id must be a positive integer.");
  const { action, note } = validate(moderationSchema, await readJson(req), "moderation request");
  return json(await moderate(id, action, note));
});
