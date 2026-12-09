"use client";

import { Plus } from "lucide-react";
import { ui } from "@/lib/stores";

export function SubmitButton() {
  return (
    <button type="button" onClick={() => ui.openSubmit()} className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-accent-ink transition hover:brightness-105">
      <Plus className="size-4" /> New submission
    </button>
  );
}
