"use client";

import { Command, Moon, Plus, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { setTheme, themeStore, ui } from "@/lib/stores";

const NAV = [
  { href: "/", label: "Explore" },
  { href: "/pick", label: "Smart Pick" },
  { href: "/simulate", label: "Simulate" },
  { href: "/router", label: "Router" },
  { href: "/duel", label: "Duel" },
  { href: "/map", label: "Value map" },
  { href: "/submissions", label: "Submissions" },
];

export function Header() {
  const pathname = usePathname();
  const theme = themeStore.use();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1320px] items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="group flex items-baseline gap-1.5" aria-label="Tokenwise home">
          <span className="font-display text-[28px] leading-none tracking-tight">Tokenwise</span>
          <span className="size-2 rounded-full bg-accent transition-transform group-hover:scale-125" aria-hidden />
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(n.href) ? "page" : undefined}
              className={cn(
                "relative rounded-full px-3 py-1.5 text-sm whitespace-nowrap transition-colors",
                active(n.href) ? "bg-ink text-bg" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
              )}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={ui.openPalette}
            className="hidden h-9 items-center gap-2 rounded-full border border-line bg-surface px-3 text-sm text-ink-2 transition hover:border-line-strong hover:text-ink sm:flex"
          >
            <Command className="size-3.5" />
            <span className="hidden xl:inline">Search &amp; commands</span>
            <span className="num rounded border border-line px-1 text-[10px]">Ctrl K</span>
          </button>
          <button
            type="button"
            onClick={() => ui.openSubmit()}
            className="flex h-9 items-center gap-1.5 rounded-full bg-accent px-3.5 text-sm font-medium text-accent-ink transition hover:brightness-105 active:scale-[0.98]"
          >
            <Plus className="size-4" />
            <span className="hidden sm:inline">Suggest</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink-2 transition hover:text-ink"
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          >
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <button
            type="button"
            className="grid size-9 place-items-center rounded-full border border-line lg:hidden"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label="Menu"
          >
            <span className="flex flex-col gap-1" aria-hidden>
              <span className="h-px w-4 bg-ink" />
              <span className="h-px w-4 bg-ink" />
            </span>
          </button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-line px-4 py-2 lg:hidden" aria-label="Mobile">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setOpen(false)}
              className={cn("block rounded-lg px-3 py-2.5 text-sm", active(n.href) ? "bg-surface-2 font-medium" : "text-ink-2")}
            >
              {n.label}
            </Link>
          ))}
          <button type="button" onClick={() => { setOpen(false); ui.openPalette(); }} className="block w-full rounded-lg px-3 py-2.5 text-left text-sm text-ink-2">
            Search &amp; commands
          </button>
        </nav>
      )}
    </header>
  );
}
