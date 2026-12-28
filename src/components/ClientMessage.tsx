"use client";

import { sourceLabel } from "@/lib/conversation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useOptionalHighlight } from "@/components/SourceHighlight";
import { bubble, ChatViewToggle, useChatView, Waveform } from "@/components/ChatView";
import { Mic } from "@/components/icons";
import { card, InfoTip, monoLabel } from "@/components/ui";
import { replyToneSpans, segmentToned, toneSpans, type MessageTone, type ToneSpan } from "@/lib/highlight";
import type { Proposal } from "@/lib/reply";
import { markedLines } from "@/lib/reply-lines";
import { isFreelancerLine, type Sentence } from "@/lib/sentences";
import type { BriefItem } from "@/lib/status";

/* The marks' side padding is taken back by a margin: otherwise "ASAP." looks like "ASAP .". */
/** Each status's highlight. Its name is on the words too (tooltip and screen-reader label), and on the item they lead to. */
export const TONE_CLASS: Record<MessageTone, string> = {
  confirmed: "bg-ok-bg text-ok-fg",
  unclear: "bg-unclear-bg text-unclear-fg",
  later: "bg-later-bg text-later-fg",
  out: "bg-out-bg text-out-fg",
  /** A quote the client later replaced: kept visible, greyed and struck. */
  replaced: "bg-missing-bg text-muted line-through decoration-muted decoration-1",
};
/** The selected item's words: a 2px ring in its status colour. */
export const RING_CLASS: Record<MessageTone, string> = {
  confirmed: "ring-2 ring-ok-dot",
  unclear: "ring-2 ring-unclear-dot",
  later: "ring-2 ring-later-dot",
  out: "ring-2 ring-out-dot",
  replaced: "ring-2 ring-missing",
};
export const TONE_NAME: Record<MessageTone, string> = { confirmed: "Confirmed", unclear: "Unclear", later: "Later", out: "Out of scope", replaced: "Replaced" };

/** The id of an item's row on the Review tab: a click on its words scrolls there. */
export const itemRowId = (itemId: string) => `review-item-${itemId}`;

/** The id of a proposal's card on the Client reply tab: a click on its reply words opens it. */
export const proposalCardId = (proposalId: string) => `proposal-${proposalId}`;

const smooth = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Scrolls to a proposal's card and focuses it, unfolding "Reviewed" if it is in there. */
export function showProposalCard(proposalId: string) {
  const el = document.getElementById(proposalCardId(proposalId));
  if (!el) return;
  const fold = el.closest("details");
  if (fold) fold.open = true;
  el.scrollIntoView({ block: "center", behavior: smooth() ? "smooth" : "auto" });
  el.focus({ preventScroll: true });
}

/** Sentences grouped into blocks: one per chat message (so "You" lines stand apart), one for a plain message. */
function blocks(sentences: readonly Sentence[]): Sentence[][] {
  const out: Sentence[][] = [];
  for (const s of sentences) {
    const last = out.at(-1);
    if (last && last[0].message === s.message && isFreelancerLine(last[0]) === isFreelancerLine(s)) last.push(s);
    else out.push([s]);
  }
  return out;
}

/**
 * The client's message, full width, with every verified quote coloured by its
 * item's status (toneSpans: exact offsets only, never a guess; "You" lines
 * never). On the Review tab a quote is a button that scrolls to its item, and
 * the item (or question) the visitor picked is outlined here. Without a
 * SourceProvider (the landing walkthrough) it is static, with no card of its own.
 */
export function ClientMessage({
  sentences,
  replySentences = [],
  items,
  title = "Client's message",
  collapsible = true,
  hint,
  proposals = [],
  onOpenProposal,
  follow = true,
}: {
  sentences: readonly Sentence[];
  replySentences?: readonly Sentence[];
  items: readonly BriefItem[];
  title?: string;
  /** At most 45vh with "Show full message": cut, never a scroll inside the page's scroll. */
  collapsible?: boolean;
  /** Behind the (i) beside the title. */
  hint?: ReactNode;
  /** The reply's proposals: pending or kept open (amber) and confirmations (green) are coloured in the reply. */
  proposals?: readonly Proposal[];
  /** Opens a proposal on the Client reply tab. */
  onOpenProposal?: (id: string) => void;
  /** A click on highlighted words scrolls to their item. Off where a panel beside the message shows it. */
  follow?: boolean;
}) {
  const api = useOptionalHighlight();
  const active = api?.active ?? null;
  const all = [...sentences, ...replySentences];
  const spans = [...toneSpans(all, items), ...replyToneSpans(all, proposals, items)];
  const lit = active?.spans ?? [];
  const marks = markedLines(proposals, items);
  const [view, setView] = useChatView();
  // The landing page's own walkthrough keeps its lines as they are.
  const chat = !!api && view === "chat";
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const firstLit = useRef<HTMLElement | null>(null);
  const keepFirst = (el: HTMLElement | null) => {
    firstLit.current = el;
  };

  // "Show full message" only when the message is taller than the box.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !collapsible) return;
    // It reports once by itself before the first paint. Measuring here as well made phones lay the page out twice.
    const ro = new ResizeObserver(() => setOverflows(el.scrollHeight > el.clientHeight + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, [collapsible]);

  // An item or question was picked: its words scroll into view (inside the box too), unless the click came from here.
  useEffect(() => {
    // Cut: the words may be in the hidden part, so the whole message opens.
    const el = box.current;
    if (active && firstLit.current && el && getComputedStyle(el).overflowY === "hidden" && firstLit.current.getBoundingClientRect().bottom > el.getBoundingClientRect().bottom) setExpanded(true);
    if (active && active.origin !== "message") firstLit.current?.scrollIntoView({ block: "nearest", behavior: smooth() ? "smooth" : "auto" });
  }, [active]);

  function pick(span: ToneSpan) {
    if (!api) return;
    const link = span.link ?? { kind: "item", id: span.itemId };
    if (link.kind === "proposal") return onOpenProposal?.(link.id);
    // A replaced quote: the line that replaced it lights up and scrolls into view here.
    if (link.kind === "line") return api.toggle({ key: `line:${span.itemId}`, spans: [link.span], targets: [span.itemId], origin: "message" });
    const key = `item:${link.id}`;
    if (active?.key !== key) api.toggle({ key, spans: [{ start: span.start, end: span.end }], targets: [link.id], origin: "message" });
    if (follow) document.getElementById(itemRowId(link.id))?.scrollIntoView({ block: "center", behavior: smooth() ? "smooth" : "auto" });
  }

  function describe(span: ToneSpan, text: string) {
    const link = span.link;
    if (link?.kind === "line") return `Replaced by ${sourceLabel(all, link.sentenceId)}: “${text}”. Show the replacing line`;
    if (link?.kind === "proposal") return `${TONE_NAME[span.tone]}: “${text}”. Open its proposal on the Client reply tab`;
    return `${TONE_NAME[span.tone]}: “${text}”. Show its item`;
  }

  // The first highlighted words are the ones scrolled into view.
  const firstLitId = all.find((s) => lit.some((x) => x.start < s.end && x.end > s.start))?.id;
  /** `tag`: the source ("SS1·L1") is said once for each chat line, not before each of its sentences. */
  const sentence = (s: Sentence, tag: boolean) => {
    const own = isFreelancerLine(s);
    // "You" lines: context only, grey, never coloured.
    const segments = segmentToned(s, own ? [] : spans, lit);
    const firstIdx = s.id === firstLitId ? segments.findIndex((x) => x.active) : -1;
    return (
      <span key={s.id} data-sentence={s.id}>
        {tag && <span className="mr-1 text-[11px] text-muted select-none">{s.source ?? s.id}</span>}
        {marks.has(s.id) && <span className="mr-1 text-muted">{marks.get(s.id)} · </span>}
        {segments.map((seg, i) => {
          const ref = i === firstIdx ? keepFirst : undefined;
          if (!seg.tone || !seg.itemId) {
            return seg.active ? (
              <mark key={`${i}-${active?.key}`} ref={ref} className="scroll-my-24 rounded-[5px] bg-transparent box-decoration-clone text-ink ring-2 ring-ink">
                {seg.text}
              </mark>
            ) : (
              <span key={i}>{seg.text}</span>
            );
          }
          const span = spans.find((x) => x.itemId === seg.itemId)!;
          const replaced = span.link?.kind === "line" ? span.link : null;
          const cls = `scroll-my-24 rounded-[5px] box-decoration-clone -mx-0.5 px-0.5 ${TONE_CLASS[seg.tone]} ${seg.active ? RING_CLASS[seg.tone] : ""}`;
          // "replaced by R1" once, after the quote's last piece; inline-block so the strike doesn't run through it.
          const tag =
            replaced && segments[i + 1]?.itemId !== seg.itemId ? (
              <span data-replaced-by={replaced.sentenceId} className="ml-1 inline-block rounded px-1 text-[11px] leading-5 text-muted">
                replaced by {sourceLabel(all, replaced.sentenceId)}
              </span>
            ) : null;
          return api ? (
            // A span, not a <button>: Chrome lays a button out as inline-block, so a long quote wouldn't wrap with the text.
            <span
              key={`${i}-${seg.active ? active?.key : ""}`}
              ref={ref}
              role="button"
              tabIndex={0}
              data-source-trigger
              data-span-item={seg.itemId}
              data-tone={seg.tone}
              data-link={span.link?.kind}
              aria-label={describe(span, seg.text)}
              title={TONE_NAME[seg.tone]}
              className={`cursor-pointer ${cls}`}
              onClick={() => pick(span)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                pick(span);
              }}
            >
              {seg.text}
              {tag}
            </span>
          ) : (
            <mark key={i} data-span-item={seg.itemId} data-tone={seg.tone} className={cls}>
              {seg.text}
              {tag}
            </mark>
          );
        })}{" "}
      </span>
    );
  };

  /** "replaces V1": what a line corrected, beside the words that did it. */
  const replacedBy = (b: readonly Sentence[]) => [
    ...new Set(
      items.flatMap((i) => {
        const later = i.status === "Superseded" ? items.find((x) => x.id === i.supersededBy) : undefined;
        return later && b.some((s) => s.id === later.sentenceId) && !b.some((s) => s.id === i.sentenceId) ? [sourceLabel(all, i.sentenceId)] : [];
      }),
    ),
  ];

  const chatList = (group: readonly Sentence[]) =>
    blocks(group).map((b) => {
      const own = isFreelancerLine(b[0]);
      const source = b[0].source;
      const replaces = own ? [] : replacedBy(b);
      return (
        <div key={b[0].id} data-bubble={own ? "you" : "client"} data-own={own || undefined} className={`flex max-w-none! flex-col ${own ? "items-end" : "items-start"}`}>
          <div className={`max-w-[88%] sm:max-w-[72%] ${bubble(own)}`}>
            {source && /^V\d+$/.test(source) && (
              <span className="mb-0.5 flex items-center gap-2">
                <Mic aria-hidden className="size-4 shrink-0 text-muted" />
                <Waveform />
                <span className="sr-only">Voice note</span>
              </span>
            )}
            <p className="text-[15px] leading-[1.7]">
              {own && <span className="sr-only">You: </span>}
              {/* S1, S2: the items below name them. A chat line has one source for the whole bubble. */}
              {b.map((s) => sentence(s, !s.source))}
            </p>
          </div>
          <span className="flex flex-wrap items-center gap-1.5 px-1 pt-0.5 text-[11px] leading-4 text-muted">
            {own ? "You" : "Client"}{source && ` · ${source}`}
            {replaces.length > 0 && (
              <span data-replaces className="rounded bg-missing-bg px-1.5 font-medium text-missing-fg">
                replaces {replaces.join(", ")}
              </span>
            )}
          </span>
        </div>
      );
    });

  const list = (group: readonly Sentence[]) =>
    chat ? chatList(group) :
    blocks(group).map((b) => {
      const own = isFreelancerLine(b[0]);
      return (
        <p key={b[0].id} data-own={own || undefined} className={own ? "text-muted" : "text-ink"}>
          {own && (
            <span className="mr-1.5 text-[12px] text-muted" title="Your own line: context only, never a requirement">
              You:
            </span>
          )}
          {b.map((s, i) => sentence(s, i === 0 || !s.source || s.source !== b[i - 1].source))}
        </p>
      );
    });

  return (
    <section data-source-panel data-tour={api ? "source" : undefined} aria-labelledby={api ? "source-heading" : undefined} className="min-w-0">
      <div className={api ? card : ""}>
        {api && (
          <div className="flex items-center gap-1 px-5 pt-3 lg:px-4 lg:pt-2">
            <h2 id="source-heading" className={`${monoLabel} text-muted`}>
              {title}
            </h2>
            {hint && (
              <InfoTip label="How to use this message" align="left">
                {hint}
              </InfoTip>
            )}
            <span className="ml-auto">
              <ChatViewToggle view={view} onChange={setView} />
            </span>
          </div>
        )}
        <div
          ref={box}
          data-message-box
          className={`flex flex-col gap-2 ${api ? "px-5 pt-1 pb-4 lg:px-4 lg:pb-3 lg:[&>*]:max-w-[92ch] lg:text-[15px] lg:leading-[1.75]" : ""} text-[16px] leading-[1.85] break-words ${collapsible && !expanded ? "max-h-[45vh] overflow-y-hidden" : ""}`}
        >
          {api && (
            <p aria-live="polite" className="text-sm text-muted empty:hidden">
              {active && lit.length === 0 ? "No client sentence supports this." : ""}
            </p>
          )}
          {list(sentences)}
          {replySentences.length > 0 && (
            <>
              <h3 className="border-t border-line-soft pt-3 text-xs font-semibold tracking-[0.04em] text-muted uppercase">Client reply</h3>
              {list(replySentences)}
            </>
          )}
        </div>
        {collapsible && (overflows || expanded) && (
          <button
            type="button"
            aria-expanded={expanded}
            className="w-full rounded-b-xl border-t border-line-soft px-5 py-2 text-left text-sm font-medium text-ink hover:bg-field lg:px-4 pointer-coarse:min-h-11"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "Show less" : "Show full message"}
          </button>
        )}
      </div>
    </section>
  );
}
