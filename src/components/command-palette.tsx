"use client";

import { ArrowRight, Calculator, Filter, Moon, Plus, Search, SortAsc, Sparkles, Swords } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ProviderDot } from "@/components/ui";
import { cn } from "@/lib/cn";
import { WORKLOAD_PRESETS } from "@/lib/cost";
import { formatPrice, formatTokens } from "@/lib/format";
import { parseModelQuery, serializeModelQuery, SORT_KEYS, type ModelQuery } from "@/lib/schemas";
import { applyPreset, setTheme, themeStore, ui } from "@/lib/stores";
import { CAPABILITIES, CAPABILITY_LABELS, type ModelView } from "@/lib/types";

interface Item {
  id: string;
  group: "Models" | "Filters" | "Sort" | "Workloads" | "Go to" | "Actions";
  label: string;
  hint?: string;
  keywords?: string;
  icon: React.ReactNode;
  run: () => void;
}

const SORT_LABEL: Record<(typeof SORT_KEYS)[number], string> = {
  price: "Cheapest first",
  context: "Largest context first",
  intelligence: "Most intelligent first",
  newest: "Newest first",
  name: "Name A→Z",
};

/** Score an item against the query: prefix > word-prefix > substring. 0 = no match. */
function score(item: Item, q: string): number {
  if (!q) return 1;
  const label = item.label.toLowerCase();
  const hay = `${label} ${item.keywords ?? ""} ${item.hint ?? ""}`.toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.every((w) => hay.includes(w))) return 0;
  const first = words[0];
  if (label.startsWith(first)) return 3;
  if (label.split(/[\s.-]/).some((w) => w.startsWith(first))) return 2;
  return 1;
}

/**
 * Ctrl/Cmd+K palette: jump to any model, toggle filters, change sort, switch
 * workload presets or run actions — all from the keyboard.
 */
export function CommandPalette({ catalog }: { catalog: ModelView[] }) {
  const router = useRouter();
  const theme = themeStore.use();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);

  useEffect(() => {
    const on = () => {
      setQ("");
      setActive(0);
      setOpen(true);
    };
    window.addEventListener("tw:palette", on);
    return () => window.removeEventListener("tw:palette", on);
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      requestAnimationFrame(() => input.current?.focus());
    }
    if (!open && d.open) d.close();
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const current = (): ModelQuery =>
      typeof window !== "undefined" && window.location.pathname === "/" ? parseModelQuery(new URLSearchParams(window.location.search)) : parseModelQuery({});
    const go = (patch: Partial<ModelQuery>) => {
      const qs = serializeModelQuery({ ...current(), ...patch });
      router.push(qs ? `/?${qs}` : "/");
    };

    const list: Item[] = catalog.map((m) => ({
      id: `m:${m.id}`,
      group: "Models",
      label: m.name,
      hint: `${m.provider} · ${formatPrice(m.blendedPrice)}/1M · ${formatTokens(m.contextWindow)}`,
      keywords: `${m.id} ${m.provider} ${m.speedTier}`,
      icon: <ProviderDot id={m.providerId} />,
      run: () => router.push(`/models/${m.id}`),
    }));

    for (const c of CAPABILITIES) {
      list.push({
        id: `f:${c}`,
        group: "Filters",
        label: `Only models with ${CAPABILITY_LABELS[c]}`,
        keywords: `filter ${c} capability`,
        icon: <Filter className="size-4" />,
        run: () => {
          const caps = new Set(current().caps ?? []);
          caps.add(c);
          go({ caps: [...caps] });
        },
      });
    }
    list.push(
      { id: "f:1m", group: "Filters", label: "1M+ token context window", keywords: "filter context long", icon: <Filter className="size-4" />, run: () => go({ minContext: 1_000_000 }) },
      { id: "f:cheap", group: "Filters", label: "Under $1 per 1M tokens (blended)", keywords: "filter cheap budget price", icon: <Filter className="size-4" />, run: () => go({ maxPrice: 1 }) },
      { id: "f:clear", group: "Filters", label: "Clear all filters", keywords: "reset", icon: <Filter className="size-4" />, run: () => router.push("/") },
    );
    for (const s of SORT_KEYS) {
      list.push({ id: `s:${s}`, group: "Sort", label: `Sort: ${SORT_LABEL[s]}`, keywords: `sort order ${s}`, icon: <SortAsc className="size-4" />, run: () => go({ sort: s, order: undefined }) });
    }
    for (const p of WORKLOAD_PRESETS) {
      list.push({
        id: `w:${p.id}`,
        group: "Workloads",
        label: `Workload: ${p.label}`,
        hint: p.hint,
        keywords: "preset simulate cost",
        icon: <Calculator className="size-4" />,
        run: () => {
          applyPreset(p.id);
          ui.toast(`Workload set to ${p.label}`);
        },
      });
    }
    list.push(
      { id: "g:explore", group: "Go to", label: "Explore models", icon: <ArrowRight className="size-4" />, run: () => router.push("/") },
      { id: "g:simulate", group: "Go to", label: "Cost simulator", keywords: "estimate monthly bill", icon: <Calculator className="size-4" />, run: () => router.push("/simulate") },
      { id: "g:pick", group: "Go to", label: "Smart Pick — rank models by what matters to you", keywords: "recommend score weights best choose", icon: <Sparkles className="size-4" />, run: () => router.push("/pick") },
      { id: "g:router", group: "Go to", label: "Traffic Router — split requests across models", keywords: "route cascade savings tiers mix", icon: <Calculator className="size-4" />, run: () => router.push("/router") },
      { id: "g:duel", group: "Go to", label: "Model Duel", keywords: "compare versus", icon: <Swords className="size-4" />, run: () => router.push("/duel") },
      { id: "g:map", group: "Go to", label: "Value map", keywords: "chart scatter pareto", icon: <Sparkles className="size-4" />, run: () => router.push("/map") },
      { id: "g:subs", group: "Go to", label: "Community submissions", icon: <ArrowRight className="size-4" />, run: () => router.push("/submissions") },
      { id: "a:suggest", group: "Actions", label: "Suggest a new model", icon: <Plus className="size-4" />, run: () => ui.openSubmit({ type: "new_model" }) },
      { id: "a:report", group: "Actions", label: "Report a price change", icon: <Plus className="size-4" />, run: () => ui.openSubmit({ type: "price_change" }) },
      { id: "a:theme", group: "Actions", label: `Switch to ${theme === "dark" ? "light" : "dark"} theme`, keywords: "dark mode", icon: <Moon className="size-4" />, run: () => setTheme(theme === "dark" ? "light" : "dark") },
    );
    return list;
  }, [catalog, router, theme]);

  const results = useMemo(() => {
    const scored = items.map((it) => ({ it, s: score(it, q.trim()) })).filter((x) => x.s > 0);
    // With no query, show a curated start screen instead of 70 rows.
    if (!q.trim()) return scored.filter(({ it }) => it.group !== "Models" || ["m:claude-sonnet-5-5", "m:gpt-6.2-sol", "m:gemini-4-hydrogen", "m:deepseek-v4-flash"].includes(it.id)).map((x) => x.it);
    return scored.sort((a, b) => b.s - a.s).slice(0, 40).map((x) => x.it).sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));
  }, [items, q]);

  const run = (item?: Item) => {
    if (!item) return;
    setOpen(false);
    item.run();
  };
  const idx = Math.min(active, Math.max(0, results.length - 1));

  return (
    <dialog
      ref={dialog}
      onClose={() => setOpen(false)}
      onClick={(e) => e.target === e.currentTarget && setOpen(false)}
      aria-label="Command palette"
      className="m-auto mt-[12vh] w-[min(640px,94vw)] overflow-hidden rounded-2xl border border-line-strong bg-surface p-0 text-ink shadow-card backdrop:bg-black/45 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="size-4 text-ink-3" />
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              run(results[idx]);
            }
          }}
          placeholder="Search models, filters, workloads, actions…"
          className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3 focus-visible:outline-none"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={results[idx]?.id}
        />
        <span className="num text-[10px] text-ink-3">ESC</span>
      </div>
      <ul id="palette-list" role="listbox" className="max-h-[56vh] overflow-y-auto p-2">
        {results.length === 0 && <li className="px-3 py-8 text-center text-sm text-ink-3">Nothing matches “{q}”.</li>}
        {results.map((it, i) => (
          <li key={it.id} role="presentation">
            {(i === 0 || results[i - 1].group !== it.group) && (
              <div className="px-3 pt-3 pb-1 text-[10px] font-semibold tracking-[0.14em] text-ink-3 uppercase">{it.group}</div>
            )}
            <div
              id={it.id}
              role="option"
              aria-selected={i === idx}
              onMouseMove={() => setActive(i)}
              onClick={() => run(it)}
              className={cn("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm", i === idx ? "bg-ink text-bg" : "text-ink")}
            >
              <span className={cn("grid size-5 place-items-center", i === idx ? "text-bg" : "text-ink-2")}>{it.icon}</span>
              <span className="flex-1 truncate">{it.label}</span>
              {it.hint && <span className={cn("hidden truncate text-xs sm:block", i === idx ? "text-bg/70" : "text-ink-3")}>{it.hint}</span>}
            </div>
          </li>
        ))}
      </ul>
      <div className="flex gap-4 border-t border-line px-4 py-2 text-[11px] text-ink-3">
        <span>↑↓ navigate</span>
        <span>↵ select</span>
        <span>esc close</span>
      </div>
    </dialog>
  );
}

const ORDER: Item["group"][] = ["Models", "Filters", "Sort", "Workloads", "Go to", "Actions"];
