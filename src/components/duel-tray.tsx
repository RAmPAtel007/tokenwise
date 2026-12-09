"use client";

import { Swords, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ProviderDot } from "@/components/ui";
import { cn } from "@/lib/cn";
import { duelStore, MAX_DUEL } from "@/lib/stores";
import type { ModelView } from "@/lib/types";

/** Sticky bottom bar holding up to 3 pinned models for the Model Duel. */
export function DuelTray({ catalog }: { catalog: ModelView[] }) {
  const ids = duelStore.use();
  const pathname = usePathname();
  const pinned = ids.map((id) => catalog.find((m) => m.id === id)).filter((m): m is ModelView => Boolean(m));
  if (!pinned.length || pathname.startsWith("/duel")) return null;

  const slots = Array.from({ length: MAX_DUEL }, (_, i) => pinned[i] ?? null);
  const href = `/duel?ids=${pinned.map((m) => encodeURIComponent(m.id)).join(",")}`;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-3">
      <div className="rise pointer-events-auto flex max-w-full items-center gap-2 overflow-x-auto rounded-2xl border border-line-strong bg-surface/95 p-2 shadow-card backdrop-blur">
        <span className="hidden items-center gap-1.5 pl-2 pr-1 text-xs font-semibold tracking-wide text-ink-3 uppercase sm:flex">
          <Swords className="size-4 text-accent" /> Duel
        </span>
        {slots.map((m, i) =>
          m ? (
            <span key={m.id} className="flex shrink-0 items-center gap-2 rounded-xl bg-surface-2 py-1.5 pr-1.5 pl-3 text-sm">
              <ProviderDot id={m.providerId} />
              <span className="max-w-[140px] truncate">{m.name}</span>
              <button
                type="button"
                onClick={() => duelStore.set(ids.filter((x) => x !== m.id))}
                className="rounded-md p-0.5 text-ink-3 hover:bg-line hover:text-ink"
                aria-label={`Remove ${m.name} from duel`}
              >
                <X className="size-3.5" />
              </button>
            </span>
          ) : (
            <span key={`empty-${i}`} className="hidden shrink-0 rounded-xl border border-dashed border-line-strong px-3 py-1.5 text-xs text-ink-3 sm:block">
              Pin a model
            </span>
          ),
        )}
        <Link
          href={href}
          aria-disabled={pinned.length < 2}
          className={cn(
            "shrink-0 rounded-xl bg-ink px-4 py-2 text-sm font-medium text-bg transition hover:opacity-90",
            pinned.length < 2 && "pointer-events-none opacity-40",
          )}
        >
          {pinned.length < 2 ? "Pin 1 more" : `Duel ${pinned.length} →`}
        </Link>
      </div>
    </div>
  );
}
