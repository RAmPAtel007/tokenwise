"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Kbd } from "@/components/ui";
import { ui } from "@/lib/stores";

const SHORTCUTS: [string[], string][] = [
  [["Ctrl", "K"], "Open search & command palette"],
  [["/"], "Focus the model search box"],
  [["S"], "Suggest a model or report a price"],
  [["D"], "Open Model Duel"],
  [["?"], "Show this help"],
  [["Esc"], "Close dialogs"],
];

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

/** Global single-key shortcuts (ignored while typing in a field). */
export function Shortcuts() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ui.openPalette();
        return;
      }
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "?") setOpen(true);
      else if (e.key === "/") {
        const search = document.querySelector<HTMLInputElement>("[data-search]");
        e.preventDefault();
        if (search) search.focus();
        else ui.openPalette();
      } else if (e.key.toLowerCase() === "s") ui.openSubmit();
      else if (e.key.toLowerCase() === "d") router.push("/duel");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      onClose={() => setOpen(false)}
      onClick={(e) => e.target === e.currentTarget && setOpen(false)}
      className="m-auto w-[min(440px,92vw)] rounded-2xl border border-line bg-surface p-0 text-ink shadow-card backdrop:bg-black/40 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 className="font-display text-2xl">Keyboard shortcuts</h2>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-full p-1 text-ink-2 hover:bg-surface-2">
          <X className="size-4" />
        </button>
      </div>
      <ul className="divide-y divide-line px-5">
        {SHORTCUTS.map(([keys, label]) => (
          <li key={label} className="flex items-center justify-between py-2.5 text-sm">
            <span className="text-ink-2">{label}</span>
            <span className="flex gap-1">{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
