import "server-only";
import type { z } from "zod";
import { fieldErrors } from "@/lib/schemas";

/**
 * One response shape for every endpoint:
 *   200/201 → { data, meta? }
 *   4xx/5xx → { error: { code, message, fields? } }
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export function json<T>(data: T, init: { status?: number; meta?: Record<string, unknown> } = {}) {
  return Response.json(init.meta ? { data, meta: init.meta } : { data }, {
    status: init.status ?? 200,
    headers: { "Cache-Control": "no-store" },
  });
}

export function validate<S extends z.ZodType>(schema: S, input: unknown, what = "request"): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) throw new ApiError(422, "validation_error", `Invalid ${what}.`, fieldErrors(r.error));
  return r.data;
}

export async function readJson(req: Request): Promise<unknown> {
  if (!req.headers.get("content-type")?.includes("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "Send a JSON body with Content-Type: application/json.");
  }
  try {
    return await req.json();
  } catch {
    throw new ApiError(400, "invalid_json", "Request body is not valid JSON.");
  }
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response> | Response;

/** Wrap a route handler: typed errors become JSON, anything else a logged 500. */
export function route<C>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof ApiError) {
        return Response.json(
          { error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) } },
          { status: err.status, headers: { "Cache-Control": "no-store" } },
        );
      }
      console.error(`[api] ${req.method} ${new URL(req.url).pathname}`, err);
      return Response.json({ error: { code: "internal_error", message: "Something went wrong." } }, { status: 500 });
    }
  };
}

/** Tiny fixed-window rate limiter for write endpoints (per process, per IP). */
const hits = new Map<string, { count: number; resetAt: number }>();
export function rateLimit(req: Request, { limit, windowMs }: { limit: number; windowMs: number }) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.resetAt < now) {
    hits.set(ip, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (++entry.count > limit) {
    throw new ApiError(429, "rate_limited", "Too many submissions. Please wait a minute and try again.");
  }
}
