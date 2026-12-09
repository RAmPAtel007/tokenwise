"use client";

import { Calculator, Check, Flag, Plus } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { duelStore, toggleDuel, ui } from "@/lib/stores";

export function ModelActions({ id, name }: { id: string; name: string }) {
  const pinned = duelStore.use().includes(id);
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => {
          const r = toggleDuel(id);
          ui.toast(r === "full" ? "Duel holds 3 models — remove one first" : r === "added" ? `${name} pinned to Duel` : `${name} removed from Duel`);
        }}
        aria-pressed={pinned}
        className={cn(
          "inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition active:scale-[0.98]",
          pinned ? "bg-accent text-accent-ink" : "bg-ink text-bg hover:opacity-90",
        )}
      >
        {pinned ? <Check className="size-4" /> : <Plus className="size-4" />}
        {pinned ? "Pinned to Duel" : "Pin to Duel"}
      </button>
      <Link href="/simulate" className="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm hover:border-line-strong">
        <Calculator className="size-4" /> Simulate costs
      </Link>
      <button
        type="button"
        onClick={() => ui.openSubmit({ type: "price_change", modelId: id })}
        className="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm hover:border-line-strong"
      >
        <Flag className="size-4" /> Report price change
      </button>
    </div>
  );
}
