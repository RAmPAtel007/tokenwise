import type { Metadata } from "next";
import { TrafficRouter } from "@/components/traffic-router";
import { MAX_TIERS, defaultTiers, type RouteTier } from "@/lib/router";
import { getAllModels } from "@/server/repo";

export const metadata: Metadata = { title: "Traffic Router" };

export default async function RouterPage({ searchParams }: PageProps<"/router">) {
  const [sp, models] = await Promise.all([searchParams, getAllModels()]);
  // ?r=modelA:80,modelB:20 restores a shared plan; anything invalid falls back to a sensible default.
  const parsed: RouteTier[] = String(sp.r ?? "")
    .split(",")
    .map((p) => p.split(":"))
    .filter((p) => p.length === 2)
    .map(([modelId, share]) => ({ modelId, share: Number(share) }));
  const valid =
    parsed.length >= 1 &&
    parsed.length <= MAX_TIERS &&
    parsed.every((t) => Number.isInteger(t.share) && t.share >= 0 && models.some((m) => m.id === t.modelId)) &&
    new Set(parsed.map((t) => t.modelId)).size === parsed.length &&
    parsed.reduce((s, t) => s + t.share, 0) === 100;

  return (
    <div className="space-y-8">
      <header className="max-w-3xl">
        <p className="mb-3 text-[11px] font-semibold tracking-[0.16em] text-accent-text uppercase">Traffic Router</p>
        <h1 className="font-display text-5xl leading-[0.95] tracking-tight sm:text-6xl">Route traffic, not budgets.</h1>
        <p className="mt-4 text-[15px] text-ink-2">
          Most requests are easy. Send them to a cheap model, escalate the hard ones to a frontier model, and see what that split does to your monthly bill.
        </p>
      </header>
      <TrafficRouter models={models} initialTiers={valid ? parsed : defaultTiers(models, [80, 20])} />
    </div>
  );
}
