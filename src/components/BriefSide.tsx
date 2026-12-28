"use client";

import { useEffect } from "react";
import { X } from "@/components/icons";
import { btnSecondary, card, monoLabel, TONE_ICONS } from "@/components/ui";
import { slidePanel } from "@/components/ui-classes";
import type { BriefDocument, DecisionStatus } from "@/lib/brief-document";
import type { Blocker } from "@/lib/readiness";

const toneOf = (status: DecisionStatus) => (status === "Missing" ? "missing" : status === "Unclear" ? "unclear" : "confirmed");
const TEXT = { missing: "text-muted", unclear: "text-unclear-fg", confirmed: "text-ok-fg" };

/** Scrolls to a decision's row in the document and outlines it for a moment. */
function showRow(key: string) {
  const row = document.querySelector<HTMLElement>(`[data-print-brief] [data-decision="${key}"]`);
  row?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  row?.animate([{ outline: "2px solid #0d0d0d", outlineOffset: "2px" }, { outline: "2px solid transparent", outlineOffset: "2px" }], { duration: 2000, easing: "ease-in" });
}

/** Wide screens, when asked for: what is still open, and every decision one click away. ✕ or Escape closes it. */
export function BriefSide({ blockers, rows, onAskClient, onClose }: { blockers: readonly Blocker[]; rows: BriefDocument["decisions"]; onAskClient?: () => void; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (e.key !== "Escape" || e.defaultPrevented || el?.closest("input:not([type=checkbox]), textarea, [data-ask-panel]") || document.querySelector("dialog[open], .driver-popover")) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <aside data-brief-side aria-label="Decisions in this brief" className={slidePanel}>
      <nav aria-label="Decisions" className={`${card} px-2 py-2`}>
        <div className="flex items-center justify-between px-2">
          <p className={`${monoLabel} text-muted`}>Decisions</p>
          <button type="button" aria-label="Close the list of decisions" title="Close (Esc)" className="-mr-2 inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-field hover:text-ink pointer-fine:size-7" onClick={onClose}>
            <X aria-hidden className="size-4" />
          </button>
        </div>
        <ul>
          {rows.map((r) => {
            const tone = toneOf(r.status);
            const Icon = TONE_ICONS[tone];
            return (
              <li key={r.key}>
                <button type="button" data-jump={r.key} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-body hover:bg-field hover:text-ink pointer-fine:min-h-8" onClick={() => showRow(r.key)}>
                  {Icon && <Icon aria-hidden className={`size-3.5 shrink-0 ${TEXT[tone]}`} />}
                  <span className="min-w-0 flex-1 truncate">{r.name}</span>
                  <span className="sr-only">{r.status}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      {blockers.length > 0 && (
        <section data-side-open aria-labelledby="side-open" className={`${card} flex flex-col gap-2 p-4`}>
          <h2 id="side-open" className={`${monoLabel} text-muted`}>
            Still open before a quote
          </h2>
          <p className="text-[15px] leading-relaxed text-ink">{blockers.map((b) => b.name).join(", ")}</p>
          {onAskClient && (
            <button type="button" className={`${btnSecondary} self-start`} onClick={onAskClient}>
              Ask the client
            </button>
          )}
        </section>
      )}
    </aside>
  );
}
