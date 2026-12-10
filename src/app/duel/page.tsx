import type { Metadata } from "next";
import { Duel } from "@/components/duel";
import { toView } from "@/lib/filter";
import { getAllModels } from "@/server/repo";

export const metadata: Metadata = { title: "Model Duel" };

export default async function DuelPage({ searchParams }: PageProps<"/duel">) {
  const { ids } = await searchParams;
  const urlIds = String(ids ?? "").split(",").map((s) => s.trim()).filter(Boolean);

  return (
    <div className="space-y-8">
      <header className="max-w-3xl">
        <p className="mb-3 text-[11px] font-semibold tracking-[0.16em] text-accent-text uppercase">Model Duel</p>
        <h1 className="font-display text-5xl leading-[0.95] tracking-tight sm:text-6xl">Head to head.</h1>
        <p className="mt-4 text-[15px] text-ink-2">Price gaps as multiples, context windows drawn to scale, and every capability difference flagged.</p>
      </header>
      <Duel catalog={(await getAllModels()).map((m) => toView(m))} urlIds={urlIds} />
    </div>
  );
}
