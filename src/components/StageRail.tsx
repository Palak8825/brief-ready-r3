"use client";

import { Check } from "@/components/icons";
import { useSyncExternalStore, type ReactNode, type Ref } from "react";
import type { View } from "@/components/AppHeader";
import type { Step } from "@/components/NextStep";
import { btnPrimary, card, monoLabel } from "@/components/ui-classes";

const WIDE = "(min-width: 1024px)";
const subscribeWide = (changed: () => void) => {
  const media = window.matchMedia(WIDE);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
};
/** Room for the stage rail beside the page; narrower screens keep the tabs in the top bar. */
export const useWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);

export interface StageStatus {
  /** Questions ticked to go out, and whether they went (copied, sent, or a sign-off link made). */
  questions: number;
  sent: boolean;
  /** Every blocker is settled. */
  ready: boolean;
  replies: number;
  pending: number;
  agreed: boolean;
  suggestions: number;
}

type Stage = { id: "review" | "send" | "reply" | "brief"; label: string; done: boolean; count?: number; countTitle?: string };

/** Where the brief is, read from what already happened: nothing here is stored or decided. */
export function stagesOf(s: StageStatus): Stage[] {
  return [
    { id: "review", label: "Review", done: s.ready || s.sent },
    { id: "send", label: "Send", done: s.sent, ...(!s.sent && s.questions > 0 && { count: s.questions, countTitle: "Questions ready to send" }) },
    { id: "reply", label: "Client reply", done: s.replies > 0 && s.pending === 0, ...(s.pending > 0 && { count: s.pending, countTitle: "Updates waiting for you" }) },
    { id: "brief", label: "Brief", done: s.agreed },
  ];
}

/**
 * Desktop: the four stages down the left, each with its state, and the next
 * step under them. Every stage can always be opened: nothing is locked. "Send"
 * is part of Review, so it opens Review at the questions.
 */
export function StageRail({ view, status, onView, onSend, children, slotRef }: { view: View; status: StageStatus; onView: (view: View) => void; onSend: () => void; /** The next step, on the tabs that don't bring their own. */ children?: ReactNode; /** Review puts its own Next step card here. */ slotRef: Ref<HTMLDivElement> }) {
  return (
    <aside data-stage-rail aria-label="Stages" className="sticky top-[72px] flex max-h-[calc(100dvh-88px)] w-64 shrink-0 flex-col gap-4 self-start overflow-y-auto pb-1 print:hidden">
      <nav aria-label="View" className={`${card} p-2`}>
        <ol className="flex flex-col gap-0.5">
          {stagesOf(status).map((s, i) => {
            const here = s.id === view;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={s.id === "send" ? undefined : here}
                  data-stage={s.id}
                  data-done={s.done || undefined}
                  data-tour={s.id === "reply" ? "tab-reply" : s.id === "brief" ? "tab-brief" : undefined}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-[10px] px-2.5 text-left text-[15px] font-medium ${here ? "bg-selected text-ink" : "text-body hover:bg-field hover:text-ink"}`}
                  onClick={() => (s.id === "send" ? onSend() : onView(s.id))}
                >
                  <span
                    aria-hidden
                    className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.done ? "bg-ok-bg text-ok-fg" : here ? "bg-ink text-white" : "border border-line-strong text-muted"}`}
                  >
                    {s.done ? <Check className="size-3.5" strokeWidth={2.5} /> : i + 1}
                  </span>
                  <span className="flex-1">
                    {s.label}
                    {s.done && <span className="sr-only"> · done</span>}
                  </span>
                  {s.count !== undefined && (
                    <span data-badge title={s.countTitle} className={`rounded-full px-1.5 text-[11px] leading-[18px] font-semibold ${s.id === "reply" ? "bg-ink text-white" : "bg-line-strong text-ink"}`}>
                      {s.count}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
        {/* Not a stage: BriefReady's own ideas, apart from the client's words. */}
        <button
          type="button"
          aria-pressed={view === "suggestions"}
          className={`mt-1 flex min-h-11 w-full items-center gap-3 rounded-[10px] border-t border-line-soft px-2.5 text-left text-[15px] font-medium ${view === "suggestions" ? "bg-selected text-ink" : "text-muted hover:bg-field hover:text-ink"}`}
          onClick={() => onView("suggestions")}
        >
          <span className="flex-1 pl-9">Suggestions</span>
          {status.suggestions > 0 && (
            <span data-badge title="Suggestions you haven’t used or dismissed" className="rounded-full bg-line-strong px-1.5 text-[11px] leading-[18px] font-semibold text-ink">
              {status.suggestions}
            </span>
          )}
        </button>
      </nav>
      <div ref={slotRef}>{children}</div>
    </aside>
  );
}

const NEXT: Record<Step, { text: string; go: string; to: View }> = {
  updates: { text: "Your client replied. Accept or reject each update.", go: "Review the updates", to: "reply" },
  send: { text: "Your questions are ready for the client.", go: "Send the questions", to: "review" },
  reply: { text: "Your questions are with the client. When they answer, paste the reply.", go: "Paste the client’s reply", to: "reply" },
  brief: { text: "Nothing is waiting. Share the brief with your client to confirm.", go: "Open the final brief", to: "brief" },
};

/** The same next step, short, on the other tabs. On the tab where it happens there is no button: it is on the page. */
export function RailNextStep({ step, view, onView, onSend }: { step: Step; view: View; onView: (view: View) => void; onSend: () => void }) {
  const next = NEXT[step];
  return (
    <section data-next-step={step} aria-labelledby="rail-next-heading" className={`${card} flex flex-col gap-3 p-4`}>
      <h2 id="rail-next-heading" className={`${monoLabel} text-muted`}>
        Next step
      </h2>
      <p className="text-[15px] text-body">{next.text}</p>
      {next.to !== view && (
        <button type="button" className={`${btnPrimary} w-full`} onClick={() => (step === "send" ? onSend() : onView(next.to))}>
          {next.go}
        </button>
      )}
    </section>
  );
}
