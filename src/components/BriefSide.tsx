"use client";

import { useSyncExternalStore, type ReactNode, type Ref } from "react";
import { btnSecondary, card, monoLabel, TONE_ICONS } from "@/components/ui";
import type { BriefDocument, DecisionStatus } from "@/lib/brief-document";
import type { Blocker } from "@/lib/readiness";

/** The same widths as the "roomy" variant in globals.css. */
const ROOM = "(min-width: 1280px)";
const ROOM_DOCKED = "(min-width: 1660px)";
const subscribe = (changed: () => void) => {
  const all = [ROOM, ROOM_DOCKED].map((q) => window.matchMedia(q));
  for (const media of all) media.addEventListener("change", changed);
  return () => {
    for (const media of all) media.removeEventListener("change", changed);
  };
};
/** Room for a panel beside the document, also with "Ask your brief" docked. */
export const useSideRoom = (docked: boolean) => useSyncExternalStore(subscribe, () => window.matchMedia(docked ? ROOM_DOCKED : ROOM).matches, () => false);

const toneOf = (status: DecisionStatus) => (status === "Missing" ? "missing" : status === "Unclear" ? "unclear" : "confirmed");
const TEXT = { missing: "text-muted", unclear: "text-unclear-fg", confirmed: "text-ok-fg" };

/** Scrolls to a decision's row in the document and outlines it for a moment. */
function showRow(key: string) {
  const row = document.querySelector<HTMLElement>(`[data-print-brief] [data-decision="${key}"]`);
  row?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  row?.animate([{ outline: "2px solid #0d0d0d", outlineOffset: "2px" }, { outline: "2px solid transparent", outlineOffset: "2px" }], { duration: 2000, easing: "ease-in" });
}

/** Wide screens: what the client agreed to, how to get the brief out, what is still open, and every decision one click away. */
export function BriefSide({
  record,
  exportsRef,
  blockers,
  rows,
  onAskClient,
}: {
  record: ReactNode;
  /** Where the document's own Copy, PDF, .md and Share buttons go. */
  exportsRef: Ref<HTMLDivElement>;
  blockers: readonly Blocker[];
  rows: BriefDocument["decisions"];
  onAskClient?: () => void;
}) {
  return (
    <aside data-brief-side aria-label="About this brief" className="sticky top-[76px] flex max-h-[calc(100dvh-84px)] min-w-0 flex-col gap-3 self-start overflow-y-auto pb-1 [scrollbar-width:thin] print:hidden">
      {record}
      <div ref={exportsRef} className="flex flex-col gap-2 empty:hidden [&>[data-link-status]]:self-start" />
      {blockers.length > 0 && (
        <section data-side-open aria-labelledby="side-open" className={`${card} flex flex-col gap-2 px-4 py-3.5`}>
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
      {rows.length > 0 && (
        <nav aria-label="Decisions" className={`${card} px-2 py-3`}>
          <p className={`${monoLabel} px-2 pb-1 text-muted`}>Decisions</p>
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
      )}
    </aside>
  );
}
