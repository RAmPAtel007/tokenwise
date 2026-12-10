import type { Metadata } from "next";
import Link from "next/link";
import { ModerationControls } from "@/components/moderation-controls";
import { SubmitButton } from "@/components/submit-button";
import { Card } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatPrice, formatTokens } from "@/lib/format";
import { CAPABILITY_LABELS, type Model } from "@/lib/types";
import { storageMode } from "@/server/db";
import { moderationPolicy } from "@/server/moderation";
import { getAllModels, listSubmissions, type StoredSubmission } from "@/server/repo";

export const metadata: Metadata = { title: "Community submissions" };
// Always read the latest rows from the database.
export const dynamic = "force-dynamic";

const TABS = ["pending", "accepted", "rejected", "all"] as const;
type Tab = (typeof TABS)[number];

const fmtTime = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export default async function SubmissionsPage({ searchParams }: PageProps<"/submissions">) {
  const requested = String((await searchParams).status ?? "");
  const [all, catalog] = await Promise.all([listSubmissions(200), getAllModels()]);
  const counts = { pending: 0, accepted: 0, rejected: 0, all: all.length };
  for (const s of all) counts[s.status]++;
  // Default to the moderation queue when there is one.
  const tab: Tab = (TABS as readonly string[]).includes(requested) ? (requested as Tab) : counts.pending ? "pending" : "all";
  const subs = tab === "all" ? all : all.filter((s) => s.status === tab);
  const byId = new Map(catalog.map((m) => [m.id, m]));
  const policy = moderationPolicy();

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="mb-3 text-[11px] font-semibold tracking-[0.16em] text-accent-text uppercase">Community</p>
          <h1 className="font-display text-5xl leading-[0.95] tracking-tight">Submissions &amp; moderation</h1>
          <p className="mt-3 text-[15px] text-ink-2">
            Reports arrive via <code className="num text-sm">POST /api/submissions</code>. Accepting a price change updates the catalog and its price history in one transaction; accepting a new model adds it to the explorer.
          </p>
        </div>
        <SubmitButton />
      </header>

      {storageMode() === "demo" && (
        <p className="rounded-xl border border-accent/40 bg-accent-soft px-4 py-3 text-sm">
          <b>Demo deployment:</b> submissions and moderation work, but in a temporary database that resets when the server restarts. Run it locally or connect Turso (see README) for permanent storage.
        </p>
      )}
      {!policy.enabled && (
        <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-2">Moderation is disabled on this deployment (set <code className="num">ADMIN_TOKEN</code> to enable it).</p>
      )}

      <nav aria-label="Filter by status" className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <Link
            key={t}
            href={`/submissions?status=${t}`}
            aria-current={tab === t ? "page" : undefined}
            className={cn("rounded-full border px-3.5 py-1.5 text-sm capitalize transition", tab === t ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink-2 hover:text-ink")}
          >
            {t} <span className="num ml-1 opacity-70">{counts[t]}</span>
          </Link>
        ))}
      </nav>

      {subs.length === 0 ? (
        <Card className="px-6 py-16 text-center">
          <p className="font-display text-3xl">{tab === "pending" ? "Queue is empty" : "Nothing here yet"}</p>
          <p className="mt-2 text-sm text-ink-2">Spotted a price change or a missing model? Submit it and it will show up here for review.</p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {subs.map((s) => (
            <li key={s.id}>
              <SubmissionCard s={s} model={s.modelId ? (byId.get(s.modelId) ?? null) : null} canModerate={policy.enabled} requiresToken={policy.requiresToken} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SubmissionCard({ s, model, canModerate, requiresToken }: { s: StoredSubmission; model: Model | null; canModerate: boolean; requiresToken: boolean }) {
  const p = s.payload;
  const pending = s.status === "pending";
  return (
    <Card className="grid gap-4 p-5 sm:grid-cols-[64px_1fr_auto] sm:items-start">
      <span className="num pt-0.5 text-sm text-ink-3">#{s.id}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium">{s.type === "price_change" ? "Price change" : "New model"}</span>
          {p.type === "price_change" ? (
            <Link href={`/models/${p.modelId}`} className="font-medium hover:underline">{model?.name ?? p.modelId}</Link>
          ) : (
            <span className="font-medium">{p.name} · {p.provider}</span>
          )}
          <StatusPill status={s.status} />
        </div>
        <div className="num mt-1.5 text-sm text-ink-2">
          {p.type === "price_change" ? (
            pending && model ? (
              <>
                In <s className="text-ink-3">{formatPrice(model.pricing.input)}</s> → <b className="text-ink">{formatPrice(p.newInputPrice)}</b> · Out{" "}
                <s className="text-ink-3">{formatPrice(model.pricing.output)}</s> → <b className="text-ink">{formatPrice(p.newOutputPrice)}</b>
              </>
            ) : (
              <>Proposed: in <b className="text-ink">{formatPrice(p.newInputPrice)}</b> · out <b className="text-ink">{formatPrice(p.newOutputPrice)}</b></>
            )
          ) : (
            <>
              {formatPrice(p.inputPrice)} / {formatPrice(p.outputPrice)} · {formatTokens(p.contextWindow)} ctx
              {p.capabilities.length > 0 && ` · ${p.capabilities.map((c) => CAPABILITY_LABELS[c]).join(", ")}`}
            </>
          )}
        </div>
        {p.note && <p className="mt-1 text-sm text-ink-3 italic">“{p.note}”</p>}
        <p className="mt-2 text-xs text-ink-3">
          Submitted {fmtTime(s.createdAt)} UTC · <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="underline hover:text-ink">source</a>
          {s.reviewedAt && <> · {s.status} {fmtTime(s.reviewedAt)} UTC</>}
          {s.reviewNote && <> · “{s.reviewNote}”</>}
        </p>
      </div>
      {pending && canModerate ? <ModerationControls id={s.id} requiresToken={requiresToken} /> : <span />}
    </Card>
  );
}

function StatusPill({ status }: { status: StoredSubmission["status"] }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[11px] font-medium capitalize",
        status === "pending" && "bg-accent-soft text-ink",
        status === "accepted" && "bg-good-soft text-good",
        status === "rejected" && "bg-bad-soft text-bad",
      )}
    >
      {status}
    </span>
  );
}
