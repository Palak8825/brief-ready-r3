"use client";

import { useEffect, useRef } from "react";
import { ChangeCards, type ChangesPanel } from "@/components/ChangeCards";
import { RING_CLASS, showProposalCard, TONE_CLASS } from "@/components/ClientMessage";
import { ReplyMatcher } from "@/components/ReplyMatcher";
import { SourceProvider, useOptionalHighlight } from "@/components/SourceHighlight";
import { SourceLabels } from "@/components/SourceLabels";
import { card, monoLabel } from "@/components/ui";
import { formatDay, formatDayTime } from "@/lib/briefs";
import { relabel } from "@/lib/conversation";
import type { ReplyTourCommand } from "@/lib/guided-tour";
import { segmentToned, type ToneSpan } from "@/lib/highlight";
import type { ReplyAction, ReplyState } from "@/lib/reply";
import type { ReplySource } from "@/lib/reply-media";
import { markedLines, replacedSpans, replyLineSpans } from "@/lib/reply-lines";
import { isFreelancerLine, type Sentence } from "@/lib/sentences";
import type { AnalyzeResponse } from "@/lib/types";

export interface ReplyProps {
  replies: ReplyState;
  /** "Match client reply" was pressed on the Brief tab: focus the reply box. */
  replyOpen: boolean;
  onReplyOpenChange: (open: boolean) => void;
  /** Once the client agreed: what they asked for since. */
  changes?: ChangesPanel;
  /** Resolves with a line to show when there was nothing to add ("Already applied…"). */
  onMatchReply: (reply: string, sources?: readonly ReplySource[]) => Promise<string | void>;
  /** A confirmation link is out and not answered yet. */
  waitingForReply?: boolean;
  onReplyAction: (action: ReplyAction) => void;
  /** Switches to the Brief tab. */
  onOpenBrief?: () => void;
  /** Set only while the request is exactly the example: offered as "Try a sample reply". */
  sampleReply?: string;
  /** The guided tour: the sample reply went into the box (clicked, or filled by the tour). */
  onSampleFilled?: () => void;
  /** The guided tour asks the box to fill in the sample reply, or to match it (a new `n` each time). */
  tourCommand?: ReplyTourCommand | null;
}

/** "10:42" today, "21 Dec 2026, 10:42" on any other day. */
function receivedTime(iso: string): string {
  const full = formatDayTime(iso);
  return formatDay(iso) === formatDay(new Date().toISOString()) ? full.slice(full.lastIndexOf(",") + 2) : full;
}

/** What the words of each colour did, as their tooltip. */
const DID: Record<ToneSpan["tone"], string> = {
  confirmed: "Answers or confirms",
  out: "Changes a decision",
  unclear: "Still vague",
  later: "For later",
  replaced: "Replaced",
};

/** The same, once the client has agreed. */
const DID_SINCE = { ...DID, out: "Asks for a change", unclear: "For you to check" };

/**
 * The client's sentences with marks: the reply's words by what they did (a
 * click opens their card), the request's words a reply replaces struck. The
 * words a source chip points at get a ring.
 */
function Words({ sentences, spans, struck, marks, did = DID }: { /** What each colour means, on hover. */ did?: typeof DID; sentences: readonly Sentence[]; spans: readonly (ToneSpan & { by?: string })[]; struck?: boolean; /** Lines that name an item the client marked. */ marks?: ReadonlyMap<string, string> }) {
  const active = useOptionalHighlight()?.active ?? null;
  const lit = active?.spans ?? [];
  const firstLit = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (active) firstLit.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [active]);
  const firstId = sentences.find((s) => lit.some((x) => x.start < s.end && x.end > s.start))?.id;
  const keep = (el: HTMLElement | null) => {
    firstLit.current = el;
  };

  return sentences.map((s, n) => {
    const own = isFreelancerLine(s);
    const segments = segmentToned(s, own ? [] : spans, lit);
    const first = s.id === firstId ? segments.findIndex((x) => x.active) : -1;
    return (
      <li key={s.id} data-line={s.id} className={struck ? "inline" : undefined}>
        <span className="mr-1.5 text-[11px] text-muted select-none">
          {/* "SS1·L1" once for each chat line, not before each of its sentences. */}
          {(!s.source || s.source !== sentences[n - 1]?.source) && (s.source ?? s.id)}
          {own && " You:"}
        </span>
        {marks?.has(s.id) && <span className="mr-1.5 text-muted">{marks.get(s.id)} ·</span>}
        {segments.map((seg, i) => {
          const ref = i === first ? keep : undefined;
          const span = seg.itemId ? spans.find((x) => x.itemId === seg.itemId) : undefined;
          if (!span || !seg.tone)
            return seg.active ? (
              <mark key={i} ref={ref} className="scroll-my-24 rounded-[5px] bg-transparent box-decoration-clone text-ink ring-2 ring-ink">
                {seg.text}
              </mark>
            ) : (
              <span key={i}>{seg.text}</span>
            );
          const ring = seg.active ? RING_CLASS[seg.tone] : "";
          if (struck)
            return (
              <span key={i} ref={ref} data-tone={seg.tone} className={`scroll-my-24 rounded-[5px] box-decoration-clone ${ring}`}>
                <s className={seg.tone === "out" ? "text-out-fg" : "text-muted"}>{seg.text}</s>
                {segments[i + 1]?.itemId !== seg.itemId && <span className="text-[11px] whitespace-nowrap text-muted"> → {span.by}</span>}
              </span>
            );
          const proposalId = span.link?.kind === "proposal" ? span.link.id : null;
          return (
            // A span, not a <button>, so a long line wraps with its highlight (as in ClientMessage).
            <span
              key={i}
              ref={ref}
              role="button"
              tabIndex={0}
              data-source-trigger
              data-tone={seg.tone}
              title={did[seg.tone]}
              aria-label={`${did[seg.tone]}: “${seg.text}”. Show its update`}
              className={`scroll-my-24 cursor-pointer rounded-[5px] box-decoration-clone px-0.5 ${TONE_CLASS[seg.tone]} ${ring}`}
              onClick={() => proposalId && showProposalCard(proposalId)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                if (proposalId) showProposalCard(proposalId);
              }}
            >
              {seg.text}
            </span>
          );
        })}{" "}
      </li>
    );
  });
}

/** Step 3 of the bar: the reply's lines and the original request on the left, the proposed updates on the right. */
export function ReplyScreen({ result, reply }: { result: AnalyzeResponse; reply: ReplyProps }) {
  const { replies, changes } = reply;
  // Requests after the agreement have cards of their own; the rest is an ordinary reply.
  const mine = new Set(changes?.views.map((v) => v.proposal.id));
  // Red for each of them, whatever it says; amber for a line only the rule saw.
  const since = new Map(changes?.views.filter((v) => v.kind !== "same").map((v) => [v.proposal.id, v.mentions ? "unclear" : "out"] as const));
  const others = mine.size ? { ...replies, proposals: replies.proposals.filter((p) => !mine.has(p.id)) } : replies;
  const ids = replies.sentences.map((s) => s.id);
  const named = [...result.sentences, ...replies.sentences];
  const replaced = replacedSpans(result.sentences, replies, result.items).map((x) => ({ ...x, by: relabel(x.by, named) }));
  return (
    <SourceProvider>
      <SourceLabels sentences={named}>
        <ReplyMatcher
          effective={result}
          replies={others}
          agreed={!!changes}
          onRequest={changes?.onRequest}
          changes={changes && changes.views.length > 0 ? <ChangeCards panel={changes} /> : undefined}
          focusRequested={reply.replyOpen}
          onFocusHandled={() => reply.onReplyOpenChange(false)}
          onMatch={reply.onMatchReply}
          waitingForReply={reply.waitingForReply}
          onAction={reply.onReplyAction}
          onOpenBrief={reply.onOpenBrief}
          sampleReply={reply.sampleReply}
          onSampleFilled={reply.onSampleFilled}
          tourCommand={reply.tourCommand ?? null}
          replyLines={
            ids.length > 0 && (
              <section data-reply-lines aria-labelledby="reply-lines-heading" className={`${card} flex flex-col gap-3 px-5 py-4`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="reply-lines-heading" className={`${monoLabel} text-muted`}>
                    Client’s reply · {replies.sentences.some((s) => s.source) ? `${ids.length} ${ids.length === 1 ? "line" : "lines"}` : ids.length > 1 ? `${ids[0]}–${ids.at(-1)}` : ids[0]}
                  </h2>
                  {replies.last?.confirmation?.receivedAt ? (
                    <span data-received className="inline-flex items-center gap-1.5 text-[13px] text-ok-dot">
                      <span aria-hidden className="size-1.5 rounded-full bg-ok-dot" />
                      Received from your link · {receivedTime(replies.last.confirmation.receivedAt)}
                    </span>
                  ) : (
                    replies.last?.confirmation && <span className="text-xs text-muted">via sign-off link</span>
                  )}
                </div>
                <ol className="flex flex-col gap-2 text-[15px] leading-relaxed text-ink">
                  <Words sentences={replies.sentences} did={changes ? DID_SINCE : DID} spans={replyLineSpans(replies, result.items, since)} marks={markedLines(replies.proposals, result.items, replies.last?.confirmation?.unsure)} />
                </ol>
              </section>
            )
          }
          originalRequest={
            <section data-original-request aria-labelledby="original-request-heading" className={`${card} flex flex-col gap-2 px-5 py-4 lg:p-4`}>
              <h2 id="original-request-heading" className={`${monoLabel} text-muted`}>
                Original request
              </h2>
              <ol className="text-[15px] leading-relaxed text-body">
                <Words struck sentences={result.sentences} spans={replaced} />
              </ol>
            </section>
          }
        />
      </SourceLabels>
    </SourceProvider>
  );
}
