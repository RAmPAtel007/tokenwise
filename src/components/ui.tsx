import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { CAPABILITY_LABELS, type Capability, type SpeedTier } from "@/lib/types";
import { providerColor } from "@/lib/format";

/** Small presentational primitives (server-safe: no hooks). */

export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div className={cn("rounded-2xl border border-line bg-surface", className)} {...p} />;
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase", className)}>{children}</div>;
}

export function ProviderDot({ id, className }: { id: string; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2.5 shrink-0 rounded-full", className)} style={{ background: providerColor(id) }} />;
}

/** Three-bar glyph: ▮▯▯ fast · ▮▮▯ balanced · ▮▮▮ deep */
export function SpeedGlyph({ tier, withLabel = false }: { tier: SpeedTier; withLabel?: boolean }) {
  const filled = tier === "fast" ? 1 : tier === "balanced" ? 2 : 3;
  const label = tier === "fast" ? "Fast" : tier === "balanced" ? "Balanced" : "Deep";
  return (
    <span className="inline-flex items-center gap-1.5" title={`${label}: ${tier === "fast" ? "low latency, light tasks" : tier === "balanced" ? "general purpose" : "frontier reasoning, slower"}`}>
      <span className="inline-flex items-end gap-[2px]" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className={cn("w-[3px] rounded-sm", i < filled ? "bg-ink" : "bg-line-strong")} style={{ height: 6 + i * 3 }} />
        ))}
      </span>
      {withLabel ? <span className="text-xs text-ink-2">{label}</span> : <span className="sr-only">{label}</span>}
    </span>
  );
}

export function CapabilityPill({ cap, on = true }: { cap: Capability; on?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        on ? "border-line-strong bg-surface-2 text-ink" : "border-dashed border-line text-ink-3 line-through decoration-ink-3/50",
      )}
    >
      {CAPABILITY_LABELS[cap]}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="num rounded border border-line-strong bg-surface-2 px-1.5 py-px text-[10px] text-ink-2">{children}</kbd>;
}

export function Bar({ percent, className, tone = "ink" }: { percent: number; className?: string; tone?: "ink" | "accent" | "good" }) {
  return (
    <span className={cn("block h-1.5 overflow-hidden rounded-full bg-surface-2", className)}>
      <span
        className={cn("block h-full rounded-full transition-[width] duration-500 ease-out", tone === "accent" ? "bg-accent" : tone === "good" ? "bg-good" : "bg-ink")}
        style={{ width: `${Math.round(Math.max(1.5, Math.min(100, percent)) * 100) / 100}%` }}
      />
    </span>
  );
}
