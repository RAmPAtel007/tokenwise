import type { Metadata } from "next";
import { SubmitButton } from "@/components/submit-button";
import { Card } from "@/components/ui";
import { formatPrice, formatTokens } from "@/lib/format";
import { CAPABILITY_LABELS } from "@/lib/types";
import { storageMode } from "@/server/db";
import { getAllModels, listSubmissions } from "@/server/repo";

export const metadata: Metadata = { title: "Community submissions" };
// Always read the latest rows from SQLite.
export const dynamic = "force-dynamic";

export default async function SubmissionsPage() {
  const [subs, catalog] = await Promise.all([listSubmissions(100), getAllModels()]);
  const byId = new Map(catalog.map((m) => [m.id, m]));
  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="mb-3 text-[11px] font-semibold tracking-[0.16em] text-accent uppercase">Community</p>
          <h1 className="font-display text-5xl leading-[0.95] tracking-tight">Submissions log</h1>
          <p className="mt-3 text-[15px] text-ink-2">Every suggestion and price report, straight from SQLite via <code className="num text-sm">POST /api/submissions</code>. Newest first.</p>
        </div>
        <SubmitButton />
      </header>

      {storageMode() === "demo" && (
        <p className="rounded-xl border border-accent/40 bg-accent-soft px-4 py-3 text-sm">
          <b>Demo deployment:</b> submissions are validated and stored, but in a temporary database that resets when the server restarts. Run it locally or connect Turso (see README) for permanent storage.
        </p>
      )}

      {subs.length === 0 ? (
        <Card className="px-6 py-16 text-center">
          <p className="font-display text-3xl">No submissions yet</p>
          <p className="mt-2 text-sm text-ink-2">Spotted a price change or a missing model? Be the first.</p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {subs.map((s) => {
            const p = s.payload;
            const model = s.modelId ? (byId.get(s.modelId) ?? null) : null;
            return (
              <li key={s.id}>
                <Card className="grid gap-4 p-5 sm:grid-cols-[80px_1fr_auto] sm:items-center">
                  <span className="num text-sm text-ink-3">#{s.id}</span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium">{s.type === "price_change" ? "Price change" : "New model"}</span>
                      <span className="font-medium">{p.type === "price_change" ? (model?.name ?? p.modelId) : `${p.name} · ${p.provider}`}</span>
                    </div>
                    <div className="num mt-1.5 text-sm text-ink-2">
                      {p.type === "price_change" ? (
                        <>
                          In <s className="text-ink-3">{formatPrice(model?.pricing.input)}</s> → <b className="text-ink">{formatPrice(p.newInputPrice)}</b> · Out{" "}
                          <s className="text-ink-3">{formatPrice(model?.pricing.output)}</s> → <b className="text-ink">{formatPrice(p.newOutputPrice)}</b>
                        </>
                      ) : (
                        <>
                          {formatPrice(p.inputPrice)} / {formatPrice(p.outputPrice)} · {formatTokens(p.contextWindow)} ctx
                          {p.capabilities.length > 0 && ` · ${p.capabilities.map((c) => CAPABILITY_LABELS[c]).join(", ")}`}
                        </>
                      )}
                    </div>
                    {p.note && <p className="mt-1 text-sm text-ink-3 italic">“{p.note}”</p>}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-ink-3 sm:flex-col sm:items-end">
                    <span className="rounded-full border border-line px-2 py-0.5 capitalize">{s.status}</span>
                    <time dateTime={s.createdAt}>{new Date(s.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</time>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
