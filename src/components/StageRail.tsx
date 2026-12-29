"use client";

import { Check, Clock, Lightbulb, MessageCircleQuestionMark } from "@/components/icons";
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { View } from "@/components/AppHeader";
import type { AskState } from "@/components/AskBrief";
import { keysTaken, plainKey } from "@/components/keys";
import { toggleRail, useRailWidth } from "@/components/rail-width";
import { card, railCount, railGroup, railRow, railText, railTool, railTint as tint } from "@/components/ui-classes";
import { WorkspaceNav } from "@/components/WorkspaceNav";

const WIDE = "(min-width: 1024px)";
const subscribeWide = (changed: () => void) => {
  const media = window.matchMedia(WIDE);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
};
/** Room for the stage rail beside the page; narrower screens get the stage bar under the header. */
export const useWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);

export interface StageStatus {
  /** Unclear items (not the ones put off until later). */
  unclear: number;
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
  const reviewed = s.ready || s.sent;
  return [
    { id: "review", label: "Review", done: reviewed, ...(!reviewed && s.unclear > 0 && { count: s.unclear, countTitle: "Unclear items" }) },
    { id: "send", label: "Send", done: s.sent, ...(!s.sent && s.questions > 0 && { count: s.questions, countTitle: "Questions ready to send" }) },
    { id: "reply", label: "Client reply", done: s.replies > 0 && s.pending === 0, ...(s.pending > 0 && { count: s.pending, countTitle: "Updates waiting for you" }) },
    { id: "brief", label: "Brief", done: s.agreed },
  ];
}

interface StagesProps {
  view: View;
  status: StageStatus;
  onView: (view: View) => void;
  /** "Send" is part of Review: it opens Review at the questions. */
  onSend: () => void;
}

const SUGGESTIONS_TITLE = "Suggestions you haven’t used or dismissed";

function Badge({ count, title, strong }: { count: number; title?: string; strong?: boolean }) {
  return (
    <span data-badge title={title} className={`rounded-full px-1.5 text-[11px] leading-[18px] font-semibold ${railCount} ${strong ? "bg-ink text-white" : "bg-line-strong text-ink"}`}>
      {count}
    </span>
  );
}

const Mark = ({ stage, here, n }: { stage: Stage; here: boolean; n: number }) => (
  <span
    aria-hidden
    className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${stage.done ? "bg-ok-bg text-ok-fg" : here ? "bg-ink text-white" : "border border-line-strong text-muted"}`}
  >
    {stage.done ? <Check className="size-3.5" strokeWidth={2.5} /> : n}
  </span>
);

const anchorOf = (id: Stage["id"]) => (id === "reply" ? "tab-reply" : id === "brief" ? "tab-brief" : undefined);

interface RailProps extends StagesProps {
  onNewBrief: () => void;
  briefCount?: number;
  onAsk: () => void;
  ask: AskState;
  /** Opens the Decision history on the Brief. Absent: the brief isn't saved, so it has none. */
  onHistory?: () => void;
  onName?: (name: string) => void;
}

/** Desktop: this brief's four stages down the left, each with its state, then what else belongs to it, then the workspace. Nothing is locked. */
export function StageRail({ view, status, onView, onSend, onNewBrief, briefCount = 0, onAsk, ask, onHistory, onName }: RailProps) {
  const icon = "mx-1 size-3.5 shrink-0";
  const mini = useRailWidth() === "strip";
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "[" || !plainKey(e) || keysTaken(document.activeElement)) return;
      e.preventDefault();
      toggleRail();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    // data-mini: a strip of icons (railText, railCount in ui-classes.ts do the rest).
    <aside data-stage-rail data-mini={mini || undefined} className="sticky top-[76px] flex max-h-[calc(100dvh-84px)] w-[180px] shrink-0 flex-col gap-2 self-start overflow-y-auto pb-1 [scrollbar-width:thin] data-mini:w-14 data-mini:[scrollbar-width:none] print:hidden">
      <nav aria-label="Stages" className={`${card} p-1.5 in-data-mini:p-1`}>
        <div className="flex items-center justify-between in-data-mini:justify-center">
          <p className={railGroup}>This brief</p>
          <button
            type="button"
            data-rail-toggle
            aria-expanded={!mini}
            aria-label={mini ? "Expand the menu" : "Collapse the menu"}
            title={mini ? "Expand the menu ( [ )" : "Collapse the menu ( [ )"}
            className="inline-flex size-11 items-center justify-center rounded-lg text-lg leading-none text-muted hover:bg-field hover:text-ink pointer-fine:size-7"
            onClick={toggleRail}
          >
            <span aria-hidden>{mini ? "»" : "«"}</span>
          </button>
        </div>
        <ol className="flex flex-col gap-0.5">
          {stagesOf(status).map((s, i) => {
            const here = s.id === view;
            return (
              <li key={s.id}>
                <button type="button" aria-current={here ? "step" : undefined} data-stage={s.id} data-done={s.done || undefined} data-tour={anchorOf(s.id)} title={s.count !== undefined ? `${s.label} · ${s.countTitle}: ${s.count}` : s.label} className={`${railRow} ${tint(here, s.done)}`} onClick={() => (s.id === "send" ? onSend() : onView(s.id))}>
                  <Mark stage={s} here={here} n={i + 1} />
                  <span className={railText}>
                    {s.label}
                    {s.done && <span className="sr-only"> · done</span>}
                  </span>
                  {s.count !== undefined && <Badge count={s.count} title={s.countTitle} strong={s.id === "reply"} />}
                </button>
              </li>
            );
          })}
        </ol>
        {/* Tools, not stages: smaller, and no numbers. BriefReady's own ideas (apart from the client's words), questions about this brief, and how it got here. */}
        <div data-tools data-tour="tools" className="mt-1.5 flex flex-col border-t border-line-soft pt-1.5">
          <p className="px-2 pb-0.5 text-[11px] font-medium text-muted in-data-mini:sr-only">Tools</p>
          <button type="button" title="Suggestions" aria-current={view === "suggestions" ? "step" : undefined} className={`${railTool} ${tint(view === "suggestions")}`} onClick={() => onView("suggestions")}>
            <Lightbulb aria-hidden className={icon} />
            <span className={railText}>Suggestions</span>
            {status.suggestions > 0 && <Badge count={status.suggestions} title={SUGGESTIONS_TITLE} />}
          </button>
          <button type="button" title="Ask your brief" data-ask-open aria-expanded={ask === "open"} className={`${railTool} ${tint(false)}`} onClick={onAsk}>
            <MessageCircleQuestionMark aria-hidden className={icon} />
            <span className={railText}>{ask === "failed" ? "Couldn’t load. Try again" : "Ask your brief"}</span>
          </button>
          {onHistory && (
            <button type="button" title="Decision history" className={`${railTool} ${tint(false)}`} onClick={onHistory}>
              <Clock aria-hidden className={icon} />
              <span className={railText}>Decision history</span>
            </button>
          )}
        </div>
      </nav>
      <WorkspaceNav briefCount={briefCount} onNewBrief={onNewBrief} onName={onName} />
    </aside>
  );
}

/** Below 1024 px: the same stages in one slim row under the header. It scrolls sideways and keeps the current stage centred. */
export function StageBar({ view, status, onView, onSend }: StagesProps) {
  const row = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    // It starts at the left, where Review is: nothing to measure on a normal first load.
    if (first.current && view === "review") {
      first.current = false;
      return;
    }
    first.current = false;
    const bar = row.current;
    const here = bar?.querySelector<HTMLElement>("[aria-current]");
    if (bar && here) bar.scrollLeft = here.offsetLeft - (bar.clientWidth - here.offsetWidth) / 2;
  }, [view]);
  const chip = "inline-flex min-h-11 items-center gap-1.5 rounded-full px-2.5 text-sm font-medium whitespace-nowrap";
  return (
    <nav data-stage-bar aria-label="Stages" className="sticky top-0 z-20 border-b border-line bg-white print:hidden">
      <div ref={row} className="relative mx-auto flex w-full max-w-[1440px] [scrollbar-width:none] gap-0.5 overflow-x-auto px-2 py-1 sm:px-4 [&::-webkit-scrollbar]:hidden">
        {stagesOf(status).map((s, i) => {
          const here = s.id === view;
          return (
            <button key={s.id} type="button" aria-current={here ? "step" : undefined} data-stage={s.id} data-done={s.done || undefined} data-tour={anchorOf(s.id)} className={`${chip} ${tint(here, s.done)}`} onClick={() => (s.id === "send" ? onSend() : onView(s.id))}>
              <Mark stage={s} here={here} n={i + 1} />
              {s.label}
              {s.done && <span className="sr-only"> · done</span>}
              {s.count !== undefined && <Badge count={s.count} title={s.countTitle} strong={s.id === "reply"} />}
            </button>
          );
        })}
        <button type="button" aria-current={view === "suggestions" ? "step" : undefined} className={`${chip} ${tint(view === "suggestions")}`} onClick={() => onView("suggestions")}>
          Suggestions
          {status.suggestions > 0 && <Badge count={status.suggestions} title={SUGGESTIONS_TITLE} />}
        </button>
      </div>
    </nav>
  );
}
