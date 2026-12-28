"use client";

import { Inbox } from "@/components/icons";
import { LoadingSteps } from "@/components/LoadingSteps";
import { nextQuestion } from "@/lib/easier";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { plainError } from "@/lib/errors";
import { proposalCardId } from "@/components/ClientMessage";
import { DecideForm } from "@/components/DecideForm";
import { ReplyKeys } from "@/components/ReplyKeys";
import { ReplyMedia, useReplyMedia } from "@/components/ReplyMedia";
import { useCutPaste } from "@/components/useCutPaste";
import { SourceButton } from "@/components/SourceHighlight";
import { useRelabel, useSourceLabel } from "@/components/SourceLabels";
import { btnMuted, btnPrimary, btnSecondary, card, InfoTip, monoLabel, Pill } from "@/components/ui";
import type { ReplySource } from "@/lib/reply-media";
import { decisionName, formatIsoDate, primaryReason, reasonLabel, reasonLabels } from "@/lib/copy";
import {
  findContradictions,
  followUpFor,
  isClearToAccept,
  leftToYou,
  MAX_REPLY_CHARS,
  openStateBefore,
  MIN_REPLY_CHARS,
  PART_NAMES,
  passagesOf,
  partsOf,
  partSummary,
  NEW_TARGET,
  type Proposal,
  type ReplyAction,
  type ReplyState,
  type UnverifiedReason,
} from "@/lib/reply";
import type { ReplyTourCommand } from "@/lib/guided-tour";
import { itemValue, LEFT_TO_YOU, NO_VALUE } from "@/lib/brief-document";
import { suggestedValue } from "@/lib/suggestions";
import { changedItems, confirmedName } from "@/lib/reply-lines";
import { NAMED_DAY_REASON, NEW_YEAR_REASON, type BriefItem } from "@/lib/status";
import { isFreelancerLine } from "@/lib/sentences";
import type { AnalyzeResponse } from "@/lib/types";

const UNVERIFIED_TEXT: Record<UnverifiedReason, string> = {
  unknown_question: "matched to a question that isn’t open",
  sentence_not_found: "cited a reply sentence that doesn’t exist",
  quote_not_in_sentence: "the quoted words aren’t in that sentence of the reply",
};

const DECIDED_TEXT: Record<Exclude<Proposal["state"], "pending">, string> = {
  accepted: "Accepted · applied to the brief",
  rejected: "Rejected · the brief is unchanged",
  kept_open: "Kept open · the question stays open",
  kept_original: "Kept the original · the brief is unchanged",
  confirms: "Confirms existing decision · nothing to change",
};

/** What the decision looks like now, in one line. */
function beforeText(effective: AnalyzeResponse, p: Proposal): string {
  const row = effective.checklist.find((r) => r.decision === p.decision);
  if (!row || row.state === "Missing") return "Missing · never mentioned";
  if (row.state === "Settled") return row.note ? `Settled · ${reasonLabel(row.note)}` : "Settled";
  if (openStateBefore(p, effective.items) === "Later") return "Later";
  const codes = row.itemIds.flatMap((id) => effective.items.find((i) => i.id === id)?.reasons ?? []);
  const reason = primaryReason([...codes.filter((c) => !c.startsWith("stated as ")), ...(row.note ? [row.note] : [])]);
  return reason ? `To be confirmed · ${reason}` : "To be confirmed";
}

/** What accepting would do. */
function afterText(effective: AnalyzeResponse, p: Proposal, easier?: string): { headline: string; detail?: string } {
  const missing = (effective.checklist.find((r) => r.decision === p.decision)?.state ?? "Missing") === "Missing";
  const date = p.parsedDate ? ` (${formatIsoDate(p.parsedDate)})` : "";
  if (p.kind === "reopens") {
    const followUp = followUpFor(p);
    return {
      headline: "The decision becomes Unclear (not reversed) · the constraint is recorded",
      ...(followUp && { detail: `Follow-up question: ${followUp}` }),
    };
  }
  if (p.kind === "later") {
    return {
      headline: "No change to version 1 · adds a note: possible later",
      detail: "Never a confirmed deliverable; anything ruled out for version 1 stays ruled out.",
    };
  }
  if (leftToYou(p)) {
    return {
      headline: "Decided by you, once you choose · counts as settled",
      detail: `Listed under Your additions with the client’s words beside it. ${p.status === "Partial" && partsOf(p).some((o) => o.status === "Clear") ? "What they did answer stays theirs. " : ""}Until then nothing changes.`,
    };
  }
  if (p.status === "Ambiguous") return { headline: "No change · the question stays open" };
  // A change the client asked for through the confirmation link: only the item they marked is replaced.
  if (p.confirmation?.action === "change" && p.status === "Clear" && !p.kind) {
    const earlier = p.confirmation.targets.map((id) => effective.items.find((i) => i.id === id)).filter((i) => i !== undefined);
    return {
      headline: `Changed by the client · ${p.label}${date}`,
      detail: earlier.length
        ? `Replaces ${earlier.map((i) => `“${i.quote}” (${i.sentenceId})`).join(", ")}, kept as evidence, marked changed. Nothing else in the brief changes.`
        : "Nothing else in the brief changes.",
    };
  }
  // "28 January" inside "by the end of January": the date becomes more specific.
  if (p.narrows?.length) {
    const earlier = p.narrows.map((id) => effective.items.find((i) => i.id === id)?.sentenceId).filter(Boolean).join(", ");
    if (p.status === "Clear") {
      return { headline: `Settled · ${p.label}`, detail: `The earlier wording (${earlier}) stays as evidence, marked clarified.` };
    }
    const followUp = followUpFor(p);
    return {
      headline: `To be confirmed · ${p.label} · ${earlier} stays as it is`,
      ...(followUp && { detail: `Follow-up question: ${followUp}` }),
    };
  }
  // "…contact and a gallery" after "home, menu, contact": the fuller answer replaces the one it repeats.
  if (p.extends?.length) {
    const earlier = p.extends.map((id) => effective.items.find((i) => i.id === id)?.sentenceId).filter(Boolean).join(", ");
    return { headline: `Updated · ${p.label}`, detail: `Replaces the earlier wording (${earlier}), which stays as evidence, marked updated.` };
  }
  if (p.kind === "refines") {
    return {
      headline: `New item${p.status === "Clear" ? "" : " · To be confirmed"} · ${p.label}`,
      detail: "Added beside the existing item, which stays as it is.",
    };
  }
  const parts = partsOf(p);
  const followUp = easier ?? followUpFor(p);
  if (parts.length > 0 && p.status === "Partial") {
    return {
      headline: parts.map((o) => `${PART_NAMES[o.part]}: ${o.status === "Clear" ? "settled" : NO_VALUE}`).join(" · "),
      ...(followUp && { detail: `Follow-up question: ${followUp}` }),
    };
  }
  if (p.status === "Partial") {
    return {
      headline: `${missing ? "New entry · To be confirmed" : "To be confirmed"} · gains this reply as evidence`,
      ...(followUp && { detail: `Follow-up question: ${followUp}` }),
    };
  }
  if (p.itemStatus === "OutOfScope") return { headline: `${missing ? "New entry: " : ""}Out of scope · ${p.label}` };
  return {
    headline: `${missing ? "New entry: " : "Settled · "}${p.label}${date}`,
    detail: "Listed under Confirmed deliverables, marked as from the client’s reply.",
  };
}

type EvidenceItem = Pick<BriefItem, "id" | "quote" | "sentenceId" | "offsets" | "label">;

/** "R1": outlines these words in the left column. */
function Source({ item }: { item: EvidenceItem }) {
  const label = useSourceLabel();
  return <SourceButton compact sourceKey={`evidence:${item.id}`} spans={item.offsets ? [item.offsets] : []} targets={[item.id]} label={label(item.sentenceId)} describe={item.label} />;
}

function Evidence({ label, item }: { label?: string; item: EvidenceItem }) {
  return (
    <p className="flex flex-wrap items-center gap-x-1 text-[15px] text-ink">
      {label && <span className="mr-1 text-sm text-muted">{label}</span>}“{item.quote}”
      <Source item={item} />
    </p>
  );
}

/** Before or after, in the client's own words. */
/** One side of a changed decision: what the brief had is tinted, the reply is white. */
function Side({ title, items }: { title: "Before" | "After"; items: EvidenceItem[] }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 rounded-[10px] px-3 py-2 ${title === "Before" ? "bg-out-bg" : "border border-line bg-white"}`}>
      <span className={`${monoLabel} text-[11px] text-body`}>{title}</span>
      {items.map((i) => (
        <Evidence key={i.id} item={i} />
      ))}
    </div>
  );
}

/** Where an update stands in the list: clear answers, then changed decisions, then vague ones, then plain confirmations. */
function rank(p: Proposal, items: readonly BriefItem[]): number {
  if (p.state === "confirms") return 3;
  if (p.innerConflict?.length || changedItems(p, items).length > 0) return 1;
  return p.status === "Clear" ? 0 : 2;
}

function ProposalCard({
  p,
  effective,
  replies,
  onAction,
}: {
  p: Proposal;
  effective: AnalyzeResponse;
  /** What the client said before: a second vague answer gets an easier question. */
  replies: ReplyState;
  onAction: (action: ReplyAction) => void;
}) {
  const [deciding, setDeciding] = useState(false);
  const source = useSourceLabel();
  const relabel = useRelabel();
  const topic = decisionName(p.decision, p.label);
  const replyEvidence = { id: `P:${p.id}`, quote: p.quote, sentenceId: p.sentenceId, offsets: p.offsets, label: p.label };

  if (p.state === "confirms" && p.confirmation) {
    return (
      <li id={proposalCardId(p.id)} tabIndex={-1} data-client-confirmed className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 py-2.5 text-[15px]">
        <span aria-hidden className="text-ok-dot">
          ✓
        </span>
        <span className="font-medium text-ink">{confirmedName(p, effective.items)}</span>
        {(p.agreesWith ?? []).map((e) => (
          <span key={e.sentenceId + e.quote} className="text-muted">
            “{e.quote}” <span className="text-xs">{source(e.sentenceId)}</span>
          </span>
        ))}
      </li>
    );
  }

  if (p.state === "confirms") {
    return (
      <li id={proposalCardId(p.id)} tabIndex={-1} className={`${card} flex flex-col gap-1 px-[18px] py-3 text-sm`}>
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[15px] font-semibold text-ink">
            {topic} <span className="text-sm font-normal text-muted">Already settled</span>
          </span>
          <Pill tone="confirmed">Confirms existing decision</Pill>
        </span>
        <Evidence label="Reply" item={replyEvidence} />
        {(p.agreesWith ?? []).map((e) => (
          <p key={e.sentenceId + e.quote} className="text-[15px] text-body">
            <span className="text-sm text-muted">Agrees with</span> “{e.quote}”{" "}
            <span className="text-xs text-muted">{source(e.sentenceId)}</span>
          </p>
        ))}
        <p className="text-muted">Information only: the brief already says this, so there is nothing to accept.</p>
      </li>
    );
  }

  if (p.state !== "pending") {
    return (
      // Narrow screens (<640px): label, quote + source and status stack; wider: one row.
      <li
        data-resolved-row
        className="flex flex-col gap-1 py-2 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3"
        id={proposalCardId(p.id)}
        tabIndex={-1}
      >
        <span className="font-semibold text-ink">{topic}</span>
        <span className="min-w-0 break-words text-body sm:flex-1">
          {p.decidedValue && "client said "}“{p.quote}” <span className="text-xs text-muted">{source(p.sentenceId)}</span>
        </span>
        <span className="text-body">{p.decidedValue ? (
            <>
              <span className="font-medium text-added-fg">Decided by you:</span> {p.decidedValue}
            </>
          ) : p.settledByYou ? (
            "Settled by you · applied to the brief"
          ) : (
            DECIDED_TEXT[p.state]
          )}</span>
        <button type="button" className={`${btnMuted} min-h-11 self-start sm:self-auto`} aria-label={`Undo: ${p.label}`} onClick={() => onAction({ type: "undo", id: p.id })}>
          Undo
        </button>
      </li>
    );
  }

  const changes = changedItems(p, effective.items);
  // A change asked for through the link may contradict nothing in code: then it is a plain accept or reject underneath.
  const conflict = findContradictions(p, effective.items).length > 0;
  // Vague again: the next question is an easier one.
  const easier = nextQuestion(p, replies, suggestedValue(effective, p.decision))?.text;
  const after = afterText(effective, p, easier);
  const reasons = reasonLabels(p.reasons.filter((r) => !r.startsWith("stated as ") && r !== "explicit exclusion" && !isDayReason(r)));
  const ask = (verb: string) => `${verb}: ${p.label}`;
  const summary = partSummary(p);
  const inner = p.innerConflict?.length ? p.innerConflict : null;
  const changed = inner !== null || changes.length > 0;
  const vague = !changed && p.status !== "Clear";
  const passages = (p.passages?.length ?? 0) > 1 ? passagesOf(p) : null;
  const evidence: EvidenceItem[] = passages
    ? passages.map((x, i) => ({ id: `P:${p.id}:${i}`, quote: x.quote, sentenceId: x.sentenceId, offsets: x.offsets, label: p.label }))
    : [replyEvidence];
  // An answer to one of your questions with nothing special about it: before "To be confirmed", after its value.
  const plain = p.status === "Clear" && !p.kind && !p.narrows?.length && !p.extends?.length && p.confirmation?.action !== "change" && p.itemStatus !== "OutOfScope";
  // "u decide", "no idea": there is no answer to accept. You decide, or ask with a suggestion.
  const left = !changed && leftToYou(p);
  const suggested = left ? suggestedValue(effective, p.decision) : null;
  const followUp = changed ? null : (easier ?? followUpFor(p, suggested));
  // A Partial answer to a plain question: accepting keeps the words and asks the follow-up. "Ask again" says so.
  const asksAgain = p.status === "Partial" && !p.kind && !p.narrows?.length && partsOf(p).length === 0 && followUp !== null;

  const details = (
    <details className="group/details text-sm">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 text-muted hover:text-ink pointer-fine:min-h-6 [&::-webkit-details-marker]:hidden">
        Details
        <span aria-hidden className="text-[9px] transition-transform group-open/details:rotate-90 motion-reduce:transition-none">
          ▶
        </span>
      </summary>
      <div className="flex flex-col gap-2 pt-1">
        {!changed &&
          (passages ? (
            passages.map((x, i) => <Evidence key={evidence[i].id} label={x.part ? PART_NAMES[x.part] : i === 0 ? "Client’s words" : "Also"} item={evidence[i]} />)
          ) : (
            <Evidence label="Client’s words" item={replyEvidence} />
          ))}
        <p className="text-[15px] text-ink">
          {/* A confirmation-link line is read by code: its answer is the client's own note, not an AI summary. */}
          <span className="text-sm text-muted">{p.confirmation ? "Proposed answer (the client’s note) " : "Proposed answer (AI summary) "}</span>
          {p.answer || p.label}
        </p>
        {p.modelStatus !== p.status && <p className="text-muted">AI said {p.modelStatus}; the wording checks lowered it</p>}
        <div className="grid gap-x-3 gap-y-1 rounded-[10px] bg-field px-3 py-2 sm:grid-cols-[auto_1fr]">
          <span className="font-medium text-muted">Before</span>
          <span className="text-body">{relabel(beforeText(effective, p))}</span>
          <span className="font-medium text-muted">
            After <span aria-hidden>→</span>
          </span>
          <span className="flex flex-col text-ink">
            <span>{relabel(after.headline)}</span>
            {after.detail && <span className="text-body">{relabel(after.detail)}</span>}
          </span>
        </div>
      </div>
    </details>
  );

  return (
    <li
      id={proposalCardId(p.id)}
      tabIndex={-1}
      data-tour="proposal-card"
      data-update={changed ? "changes" : vague ? "vague" : "clear"}
      className={`min-w-0 rounded-xl border px-[18px] py-4 ${changed ? "border-l-4 border-out-line border-l-out-dot bg-out-card" : "border-line bg-white"}`}
    >
      <div
        {...(changed && { "data-tour": "conflict-card", role: "group", "aria-label": `${inner ? "Reply contradicts itself" : "Contradiction"}: ${p.label}` })}
        className="flex flex-col gap-2.5"
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <Pill tone={changed ? "out" : left ? "added" : vague ? "unclear" : "confirmed"}>{inner ? "Says two things" : changed ? "Changes a decision" : left ? LEFT_TO_YOU : vague ? "Still vague" : "Clear"}</Pill>
          <span className="text-[15px] font-semibold text-ink">{topic}</span>
          <span className="text-[15px] text-muted">{subtitle(p)}</span>
        </div>

        {inner ? (
          <>
            <p className="text-[15px] text-ink">The reply says two different things here. Choose which answer the brief should use.</p>
            {inner.map((i) => {
              const x = passagesOf(p)[i];
              return (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <button type="button" className={btnSecondary} aria-label={`Use ${source(x.sentenceId)}: ${x.quote}`} onClick={() => onAction({ type: "choose", id: p.id, passage: i })}>
                    Use {source(x.sentenceId)}
                  </button>
                  <span className="text-[15px] text-body">“{x.quote}”</span>
                </div>
              );
            })}
            <button type="button" className={`${btnMuted} self-start`} aria-label={ask("Keep question open")} onClick={() => onAction({ type: "keepOpen", id: p.id })}>
              Keep question open
            </button>
          </>
        ) : changed ? (
          <>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Side title="Before" items={changes} />
              <Side title="After" items={evidence} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={btnPrimary} data-key="a" aria-label={ask("Use the reply")} onClick={() => onAction({ type: conflict ? "useReply" : "accept", id: p.id })}>
                Use the reply
              </button>
              <button type="button" className={btnSecondary} data-key="r" aria-label={ask("Keep the original")} onClick={() => onAction({ type: conflict ? "keepOriginal" : "reject", id: p.id })}>
                Keep the original
              </button>
              <span className="text-sm text-muted">You choose. The AI never picks.</span>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex min-w-0 flex-[1_1_18rem] flex-col gap-1">
              {vague ? (
                evidence.map((e) => <Evidence key={e.id} item={e} />)
              ) : (
                <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[15px]">
                  <span className="text-muted">{p.settled || p.kind || p.narrows?.length || p.extends?.length ? "In the brief now" : openStateBefore(p, effective.items)}</span>
                  <span aria-hidden>→</span>
                  <span className="min-w-0 font-medium text-ink">{plain ? answerValue(p) : relabel(after.headline)}</span>
                  <Source item={replyEvidence} />
                </p>
              )}
              {summary && (
                <p className="text-[15px] text-ink" data-part-summary>
                  {summary}
                </p>
              )}
              {/* "by republic day" → a date: why that one. */}
              {p.reasons.filter(isDayReason).map((r) => (
                <p key={r} className="text-sm text-muted">
                  {reasonLabel(r)}
                </p>
              ))}
              {reasons.length > 0 && !left && <p className="text-sm text-unclear-fg">{relabel(reasons.join(" · "))}</p>}
              {(p.narrows ?? []).concat(p.extends ?? []).map((id) => {
                const earlier = effective.items.find((i) => i.id === id);
                return earlier ? <Evidence key={id} label={p.narrows?.includes(id) ? "Refines" : "Updates"} item={earlier} /> : null;
              })}
              {followUp && !deciding && (
                <p className="text-sm text-muted">
                  {left ? "If you ask instead" : "Follow-up question"}: {followUp}
                </p>
              )}
              {p.aiContradiction && p.kind !== "later" && (
                <p className="text-sm text-unclear-fg">AI check: this may disagree with something the client said earlier. Compare before accepting.</p>
              )}
            </div>
            {left ? (
              deciding ? (
                <DecideForm topic={topic} suggested={suggested} onSave={(value) => onAction({ type: "decide", id: p.id, value })} onCancel={() => setDeciding(false)} />
              ) : (
                <div data-tour="decide" className="flex flex-wrap items-center gap-1">
                  <button type="button" className={btnPrimary} aria-label={ask("Decide for the client")} title="Your choice, saved as yours" onClick={() => setDeciding(true)}>
                    Decide for the client
                  </button>
                  <button type="button" className={btnSecondary} aria-label={ask("Ask instead")} title="Keep their words, still to be confirmed, and add the follow-up question" onClick={() => onAction({ type: "accept", id: p.id })}>
                    Ask instead
                  </button>
                  <button type="button" className={btnMuted} data-key="r" aria-label={ask("Reject")} onClick={() => onAction({ type: "reject", id: p.id })}>
                    Reject
                  </button>
                </div>
              )
            ) : p.status === "Ambiguous" ? (
              <div className="flex flex-wrap items-center gap-1">
                <button type="button" className={btnSecondary} aria-label={ask("Accept anyway")} title="Settle it as the client said it" onClick={() => onAction({ type: "acceptAnyway", id: p.id })}>
                  Accept anyway
                </button>
                <button type="button" className={btnMuted} aria-label={ask("Ask again")} title="Nothing changes; the question stays open" onClick={() => onAction({ type: "keepOpen", id: p.id })}>
                  Ask again
                </button>
              </div>
            ) : asksAgain ? (
              <div data-tour="decide" className="flex flex-wrap items-center gap-1">
                <button type="button" className={btnSecondary} aria-label={ask("Accept anyway")} title="Settle it as the client said it: no follow-up question" onClick={() => onAction({ type: "acceptAnyway", id: p.id })}>
                  Accept anyway
                </button>
                <button type="button" className={btnSecondary} aria-label={ask("Ask again")} title="Keep their words, still to be confirmed, and add the follow-up question" onClick={() => onAction({ type: "accept", id: p.id })}>
                  Ask again
                </button>
                <button type="button" className={btnMuted} data-key="r" aria-label={ask("Reject")} onClick={() => onAction({ type: "reject", id: p.id })}>
                  Reject
                </button>
              </div>
            ) : (
              <div data-tour="decide" className="flex flex-wrap items-center gap-1">
                <button type="button" className={btnSecondary} data-key="a" aria-label={ask("Accept")} data-tour="accept" onClick={() => onAction({ type: "accept", id: p.id })}>
                  Accept
                </button>
                <button type="button" className={btnMuted} data-key="r" aria-label={ask("Reject")} onClick={() => onAction({ type: "reject", id: p.id })}>
                  Reject
                </button>
                {p.status === "Partial" && (
                  <button type="button" className={btnMuted} aria-label={ask("Accept anyway")} title="Settle it as the client said it: no follow-up question" onClick={() => onAction({ type: "acceptAnyway", id: p.id })}>
                    Accept anyway
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {details}
      </div>
    </li>
  );
}

/**
 * Paste the client's reply; review each proposed update. Nothing reaches the
 * brief until Accept (or "Use the reply") on that one proposal.
 */
export function ReplyMatcher({
  effective,
  replies,
  focusRequested,
  onFocusHandled,
  onMatch,
  onAction,
  onOpenBrief,
  sampleReply,
  onSampleFilled,
  tourCommand = null,
  waitingForReply = false,
  replyLines,
  originalRequest,
  agreed = false,
  onRequest,
  changes,
}: {
  effective: AnalyzeResponse;
  replies: ReplyState;
  /** Set by "Match client reply" on the Brief tab: move to the reply box. */
  focusRequested: boolean;
  onFocusHandled: () => void;
  /** Switches to the Brief tab. */
  onOpenBrief?: () => void;
  /** Only for the example request: fills the box with a sample client reply. */
  sampleReply?: string;
  /** The guided tour: the sample reply is in the box. */
  onSampleFilled?: () => void;
  /** The guided tour's "Fill it for me" / "Match it for me". */
  tourCommand?: ReplyTourCommand | null;
  onMatch: (reply: string, sources?: readonly ReplySource[]) => Promise<string | void>;
  /** A confirmation link is out and not answered yet. */
  waitingForReply?: boolean;
  onAction: (action: ReplyAction) => void;
  /** The left column: the reply's lines (once there is a reply) and the original request. */
  replyLines?: ReactNode;
  originalRequest?: ReactNode;
  /** The client agreed: what comes next is measured against that. */
  agreed?: boolean;
  /** After the agreement: a line nothing was matched to can still become a change request. */
  onRequest?: (sentenceId: string) => void;
  /** The requests since the agreement, above everything else. `replies` then holds the other updates only. */
  changes?: ReactNode;
}) {
  const source = useSourceLabel();
  const [text, setText] = useState("");
  const paste = useCutPaste(text, MAX_REPLY_CHARS, setText);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // A second click before React re-renders the disabled button must not send a second request.
  const matching = useRef(false);
  const length = text.trim().length;
  const media = useReplyMedia({
    setText,
    // What the client already said, in the request and in earlier replies: a screenshot often shows it again.
    alreadyRead: [...effective.sentences.filter((s) => !isFreelancerLine(s)), ...replies.sentences].map((s) => s.text),
    named: [...effective.sentences, ...replies.sentences],
    onAdded: () => box.current?.focus(),
  });
  const canMatch = !loading && !media.busy && length >= MIN_REPLY_CHARS && text.length <= MAX_REPLY_CHARS;
  const pending = replies.proposals.filter((p) => p.state === "pending").length;
  // Every proposal that needed a choice has one ("confirms" needs none).
  const allHandled = replies.proposals.some((p) => p.state !== "confirms") && pending === 0;
  const last = replies.last;
  const lastRound = replies.proposals.filter((p) => p.round === last?.round);
  // Full cards: what still needs a choice (any reply), and this reply's information-only confirmations.
  const waiting = [
    ...lastRound.filter((p) => p.state === "pending" || p.state === "confirms"),
    ...replies.proposals.filter((p) => p.round !== last?.round && p.state === "pending"),
  ].sort((a, b) => rank(a, effective.items) - rank(b, effective.items));
  // Items the client marked correct through the link: one compact card, nothing to accept.
  const confirmed = waiting.filter((p) => p.state === "confirms" && p.confirmation);
  const updates = waiting.filter((p) => !confirmed.includes(p));
  const link = last?.confirmation;
  // One folded list: everything already accepted, rejected or kept, from every reply.
  // "Accept all clear (N)": Clear answers with no conflict of any kind; the rest need their own decision.
  const clearCount = replies.proposals.filter((p) => isClearToAccept(p, effective.items)).length;
  const reviewed = replies.proposals.filter((p) => !waiting.includes(p) && !(p.state === "confirms" && p.round !== last?.round));
  // Only open client questions, by their text: never a decision id, a dormant decision or the NEW entry.
  const stillOpen = (last?.unanswered ?? [])
    .map((id) => effective.questions.find((q) => q.id === id && !q.answeredIn))
    .filter((q) => q !== undefined);

  useEffect(() => {
    if (!focusRequested) return;
    box.current?.scrollIntoView({ block: "center" });
    box.current?.focus();
    onFocusHandled();
  }, [focusRequested, onFocusHandled]);

  function fillSample() {
    if (!sampleReply) return;
    setText(sampleReply);
    setError(null);
    onSampleFilled?.();
  }

  // The guided tour's buttons do what the visitor would: fill the sample, or match what's in the box.
  // A command from before this box was on screen (an earlier visit to the tab) is not run again.
  const handledCommand = useRef<number | null>(tourCommand?.n ?? null);
  const runTourCommand = useEffectEvent((kind: ReplyTourCommand["kind"]) => {
    if (kind === "fill") fillSample();
    // Matching a sample the tour just filled: the box state may not have re-rendered yet.
    else void match(text.trim() ? text : (sampleReply ?? text));
  });
  useEffect(() => {
    if (!tourCommand || handledCommand.current === tourCommand.n) return;
    handledCommand.current = tourCommand.n;
    runTourCommand(tourCommand.kind);
  }, [tourCommand]);

  async function match(input: string = text) {
    if (matching.current || input.trim().length < MIN_REPLY_CHARS) return;
    matching.current = true;
    setLoading(true);
    setError(null);
    setNote(null);
    try {
      setNote((await onMatch(input, media.sources)) ?? null);
      setText("");
      media.reset();
    } catch (e) {
      setError(plainError(e));
    } finally {
      matching.current = false;
      setLoading(false);
    }
  }

  // Agreed: what the client wrote since, and nobody could place. You say whether it asks for something.
  const unplaced = agreed && onRequest && !last?.confirmation ? (last?.unused ?? []) : [];
  const quoted = (ids: readonly string[]) => ids.map((id) => `${source(id)} “${replies.sentences.find((s) => s.id === id)?.text}”`).join(" · ");

  const sampleButton = sampleReply && (
    <button
      type="button"
      data-tour="sample-reply"
      className={btnSecondary}
      disabled={loading}
      onClick={() => {
        fillSample();
        box.current?.focus();
      }}
    >
      Try a sample reply
    </button>
  );
  // In a demo waiting for its first reply, the sample is the thing to do: above the box, not under it.
  const sampleFirst = waitingForReply && !last;

  // Agreed, and nothing new yet: the next message is the thing to do.
  const boxFirst = agreed && !changes && pending === 0 && !last?.unused?.length;
  const pasteBox = (
    <section aria-labelledby={last ? "paste-heading" : "reply-heading"} className={`${card} flex flex-col gap-3 px-5 py-4 lg:p-4`}>
      <div className="flex flex-col gap-1">
        <h2 id={last ? "paste-heading" : "reply-heading"} className={last ? `${monoLabel} text-muted` : "flex items-center gap-2 text-lg font-semibold text-ink"}>
          {!last && <Inbox aria-hidden className="size-5 shrink-0 text-muted" />}
          {agreed ? AFTER_AGREEMENT : last ? "Paste another reply" : "Client reply"}
        </h2>
        <div className="flex items-start gap-1">
          <p className="text-sm leading-relaxed text-body">
            {agreed ? "Paste what they sent, or add a voice note or a screenshot. Each request is checked against what they agreed to." : last ? "Paste their reply, or add a voice note or a screenshot." : "Sent your questions? When the client answers, paste the reply here, or add their voice note or a screenshot."}{agreed ? " Nothing changes in the brief until they approve it." : " Nothing changes in the brief until you accept each one."}
          </p>
          <InfoTip label="What happens to the reply">BriefReady matches it against the open questions and proposes updates.</InfoTip>
        </div>
        {last && (
          <p className="text-sm text-muted">
            {replies.texts.length === 1 ? "1 reply matched" : `${replies.texts.length} replies matched`}
            {pending > 0 && ` · ${pending} ${pending === 1 ? "update" : "updates"} waiting for you`}
          </p>
        )}
      </div>

      {waitingForReply && (
        <div data-waiting className="flex flex-col items-start gap-2 rounded-[10px] bg-selected px-3.5 py-2.5 text-[15px] text-body">
          <p>Your sign-off link is out. The client’s reply appears here by itself when they send it; nothing to paste.</p>
          {sampleFirst && sampleButton}
        </div>
      )}
      <div data-tour="reply-box" className="flex flex-col gap-3">
        <label htmlFor="reply" className="sr-only">
          The client’s reply
        </label>
        <textarea
          id="reply"
          ref={box}
          // Read from a file: room to check the words.
          rows={media.added.length ? 7 : 3}
          className="w-full resize-y rounded-[10px] border border-line-strong bg-field p-3 text-[16px] leading-relaxed text-ink lg:text-[15px] placeholder:text-missing disabled:opacity-60"
          value={text}
          disabled={loading}
          aria-describedby="reply-count"
          placeholder="Paste the client’s reply here…"
          onPaste={paste.onPaste}
          onChange={(e) => {
            paste.onChange(e.target.value);
            // Emptied: the same screenshot can be added again.
            if (!e.target.value.trim()) media.reset();
          }}
        />
        {paste.cut && (
          <p role="status" data-cut className="rounded-lg bg-unclear-bg px-3 py-2 text-sm leading-relaxed text-unclear-fg">
            That was longer than {MAX_REPLY_CHARS.toLocaleString("en-US")} characters, so the end was cut off. Match this part first, then paste the rest as a second reply.
          </p>
        )}
        <ReplyMedia media={media} text={text} disabled={loading} samples={!!sampleReply} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex flex-wrap gap-2">
            <button type="button" data-tour="match-reply" className={btnPrimary} onClick={() => void match()} disabled={!canMatch}>
              Match client reply <span aria-hidden>→</span>
            </button>
            {!sampleFirst && sampleButton}
          </span>
          <p id="reply-count" className={`text-xs ${text.length > MAX_REPLY_CHARS ? "text-out-fg" : "text-muted"}`}>
            {text.length} / {MAX_REPLY_CHARS}
            {text.length > MAX_REPLY_CHARS && " · too long, shorten it to match"}
          </p>
        </div>
        {loading && <LoadingSteps what="reply" />}
        {note && (
          <p role="status" data-already-applied className="rounded-[10px] bg-selected px-3.5 py-2.5 text-[15px] text-body">
            {note}
          </p>
        )}
        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-out-line bg-out-card px-4 py-3 text-out-fg">
            <span>{error}</span>
            <button type="button" className={`${btnSecondary} min-h-11`} onClick={() => void match()} disabled={!canMatch}>
              Try again
            </button>
          </div>
        )}
        {/* Who gets the words stays in sight; the details are one tap away. */}
        <div className="flex items-start gap-1 text-sm text-muted">
          <p>Sent to Google Gemini; voice notes go to Sarvam AI. Don’t paste confidential details.</p>
          <InfoTip label="Privacy of the reply">
            Audio and images aren’t stored. Phone numbers and emails in the text are hidden first. A reply from your sign-off link is read in this browser, with no AI call.
          </InfoTip>
        </div>
      </div>
    </section>
  );

  // Desktop: the client's words on the left, the updates on the right. Phones: reply lines, updates, then the rest.
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:gap-3 roomy:grid-cols-[320px_minmax(0,1fr)] roomy:grid-rows-[auto_1fr]">
      {replyLines && <div className="min-w-0 roomy:col-start-1 roomy:row-start-1">{replyLines}</div>}
      <div id="client-reply" className={`${boxFirst ? "order-first roomy:order-none " : ""}min-w-0 scroll-mt-4 lg:scroll-mt-20 roomy:col-start-2 roomy:row-span-2 roomy:row-start-1`}>
        {last ? (
          <section aria-labelledby={pending === 0 && changes ? "changes-heading" : pending === 0 && unplaced.length > 0 ? "unplaced-heading" : "reply-heading"} data-tour="reply-updates" className="flex flex-col gap-3.5 lg:gap-3">
            {boxFirst && pasteBox}
            {unplaced.length > 0 && (
              <section data-unplaced aria-labelledby="unplaced-heading" className="flex flex-col gap-2.5 rounded-xl border border-line bg-white px-[18px] py-4">
                <h2 id="unplaced-heading" className="text-[15px] font-semibold text-ink">
                  BriefReady couldn’t place {unplaced.length === 1 ? "this line" : "these lines"}
                </h2>
                <p className="text-[15px] text-body">Compare {unplaced.length === 1 ? "it" : "them"} with the agreement yourself. If it asks for something, make it a change request.</p>
                <ul className="flex flex-col gap-2">
                  {unplaced.map((id) => (
                    <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <span className="text-[15px] text-ink">
                        “{replies.sentences.find((s) => s.id === id)?.text}” <span className="text-xs text-muted">({source(id)})</span>
                      </span>
                      <button type="button" className={btnSecondary} aria-label={`Make it a change request: ${replies.sentences.find((s) => s.id === id)?.text}`} onClick={() => onRequest!(id)}>
                        Make it a change request
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {changes}
            {((!changes && unplaced.length === 0) || pending > 0) && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h2 id="reply-heading" className="text-lg font-semibold text-ink">
                  {pending === 0 ? "No updates waiting" : `${pending} proposed ${pending === 1 ? "update" : "updates"}`}
                </h2>
                <span className="text-[15px] text-muted">Nothing changes until you accept</span>
              </div>
              {clearCount > 0 && (
                <button
                  type="button"
                  data-tour="accept-all-clear"
                  className={btnPrimary}
                  title="Accepts only answers marked Clear. Changed decisions and vague answers wait for you. Undo works on each one."
                  onClick={() => onAction({ type: "acceptClear" })}
                >
                  Accept all clear ({clearCount})
                </button>
              )}
            </div>}
            {last.confirmation && (
              <div data-confirmation-reply className="flex flex-col gap-2 rounded-xl border border-line bg-white px-[18px] py-3 text-sm">
                <p className="text-body">
                  <span className="font-semibold text-ink">Confirmation reply</span> · version <span>v{last.confirmation.version}</span> · read by code, no AI call. Changes wait for your Accept.
                </p>
                {last.confirmation.mismatch && (
                  <p role="alert" data-version-mismatch className="rounded-[10px] bg-unclear-bg px-3 py-2 text-unclear-fg">
                    The brief changed after this link was made. Items were still matched by their id; check each update before you accept it.
                  </p>
                )}
                {last.confirmation.notMatched.length + last.confirmation.other.length > 0 && (
                  <div data-not-matched className="flex flex-col gap-1">
                    <h3 className="font-semibold text-ink">Not matched ({last.confirmation.notMatched.length + last.confirmation.other.length}) · nothing was changed</h3>
                    <ul className="flex flex-col gap-0.5 text-body">
                      {last.confirmation.notMatched.map((n) => (
                        <li key={n.id}>
                          <span className="text-xs text-muted">{n.id}</span> {n.label} · <span className="text-muted">{n.reason}</span>
                        </li>
                      ))}
                      {last.confirmation.other.map((line, i) => (
                        <li key={`o${i}`}>
                          “{line}” · <span className="text-muted">not an item line</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            {allHandled && !changes && unplaced.length === 0 && (
              <p role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ok-bg px-[18px] py-3 text-[15px] text-ok-fg">
                <span>All updates reviewed.</span>
                {onOpenBrief && (
                  <button type="button" className={btnSecondary} onClick={onOpenBrief}>
                    Open the Brief tab <span aria-hidden>→</span>
                  </button>
                )}
              </p>
            )}
            {lastRound.length === 0 && !changes && unplaced.length === 0 && <p className="text-[15px] text-body">No answers to open questions were found in this reply.</p>}
            {updates.length > 0 && (
              <ul className="flex flex-col gap-3.5 lg:gap-3">
                {updates.map((p) => (
                  <ProposalCard key={p.id} p={p} effective={effective} replies={replies} onAction={onAction} />
                ))}
              </ul>
            )}
            <ReplyKeys pending={pending} />
            {(link?.unsure ?? []).length > 0 && (
              <section data-client-unsure className={`${card} flex flex-col gap-1.5 px-[18px] py-4`}>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <Pill tone="unclear">Not sure</Pill>
                  <h3 className="text-[15px] font-semibold text-ink">{link!.unsure!.map((u) => u.label).join(", ")}</h3>
                </div>
                <p className="text-[15px] text-muted">The client isn’t sure about {link!.unsure!.length === 1 ? "this" : "these"}. The brief is unchanged: talk it through with them.</p>
              </section>
            )}
            {confirmed.length > 0 && (
              <section aria-labelledby="client-confirmed" className={`${card} px-[18px] py-4`}>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <Pill tone="confirmed">Client confirmed</Pill>
                  <h3 id="client-confirmed" className="text-[15px] font-semibold text-ink">
                    {confirmed.length} {confirmed.length === 1 ? "item" : "items"} marked correct
                  </h3>
                  <span className="text-[15px] text-muted">Nothing to accept; no status changes</span>
                </div>
                <ul className="mt-1.5 flex flex-col divide-y divide-line-soft">
                  {confirmed.map((p) => (
                    <ProposalCard key={p.id} p={p} effective={effective} replies={replies} onAction={onAction} />
                  ))}
                </ul>
              </section>
            )}

            {reviewed.length > 0 && (
              <details className={`${card} px-[18px] py-1`}>
                <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-ink">
                  Reviewed ({reviewed.length}) <span className="font-normal text-muted">· accepted, rejected or kept</span>
                </summary>
                <ul className="flex flex-col divide-y divide-line-soft pb-2">
                  {reviewed.map((p) => (
                    <ProposalCard key={p.id} p={p} effective={effective} replies={replies} onAction={onAction} />
                  ))}
                </ul>
              </details>
            )}

            <div className="flex flex-col gap-2 px-0.5 text-sm leading-relaxed text-muted">
              {(link?.skipped ?? []).length > 0 && (
                <p data-skipped>
                  <span className="font-medium text-body">Not answered by the client ({link!.skipped!.length}):</span> {link!.skipped!.join(", ")} · unchanged in the brief
                </p>
              )}
              {(link?.already ?? []).length > 0 && (
                <p data-already>
                  <span className="font-medium text-body">Already decided by you:</span> {link!.already!.map((a) => a.label).join(", ")} · the client sent the same change again, nothing was added twice
                </p>
              )}
              {(last.unused ?? []).length > 0 && unplaced.length === 0 && (
                <p data-unused>
                  <span className="font-medium text-body">Not matched:</span> {quoted(last.unused)} · check {last.unused.length === 1 ? "it" : "these"} yourself; nothing was changed
                </p>
              )}
              {(last.askedYou ?? []).length > 0 && (
                <p data-asked-you>
                  <span className="font-medium text-body">Client asked you to ({last.askedYou!.length}):</span> {quoted(last.askedYou!)} · for you to do; nothing in the brief changes
                </p>
              )}
              {stillOpen.length > 0 && (
                <div>
                  <p>
                    <span className="font-medium text-body">Not answered in this reply ({stillOpen.length})</span> · still open
                  </p>
                  <ul className="list-disc pl-5">
                    {stillOpen.map((q) => (
                      <li key={q.id}>{q.text}</li>
                    ))}
                  </ul>
                </div>
              )}
              {last.unverified.length > 0 && (
                <div>
                  <p>
                    <span className="font-medium text-body">Couldn’t verify ({last.unverified.length})</span> · not offered
                  </p>
                  <ul className="list-disc pl-5">
                    {last.unverified.map((u, i) => (
                      <li key={i}>
                        “{u.quote}” {source(u.sentenceId)} · {UNVERIFIED_TEXT[u.reason]}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        ) : (
          pasteBox
        )}
        <span className="sr-only" aria-live="polite">
          {pending > 0 ? `${pending} proposed ${pending === 1 ? "update" : "updates"} waiting` : ""}
        </span>
      </div>
      <div className="flex min-w-0 flex-col gap-4 lg:gap-3 roomy:col-start-1">
        {originalRequest}
        {last && !boxFirst && pasteBox}
      </div>
    </div>
  );
}

/** The box's heading once the client has agreed. */
export const AFTER_AGREEMENT = "New message from the client (after agreement)";

/** "Republic Day = 26 January", "live before 1 Jan 2027": explains a date, so it isn't a doubt. */
const isDayReason = (r: string) => r.startsWith(`${NAMED_DAY_REASON}: `) || r.startsWith(`${NEW_YEAR_REASON}: `);

/** The answer as the brief will show it: its date, or the client's words when the label only names the decision ("Pages"). */
const answerValue = (p: Proposal) =>
  itemValue({ label: p.label, quote: passagesOf(p).map((x) => x.quote).join(", "), parsedDate: p.parsedDate, launch: p.launch, decision: p.decision });

/** Beside the topic: the question it answers, or where an answer to no question landed. */
function subtitle(p: Proposal): string {
  // A change the client asked for on one item, whatever question about it was open.
  if (p.confirmation?.action === "change") return `Change to ${p.confirmation.label ?? decisionName(p.decision, p.label)}`;
  if (p.kind === "later") return "Possible later";
  if (p.kind === "reopens") return "Reopens a settled decision";
  if (p.kind === "refines") return p.narrows?.length ? "Refines an earlier date" : p.extends?.length ? "Updates an earlier item" : "Refines";
  // "Changes a decision" already says it; a plain update of a settled decision still names it.
  if (p.settled) return "Already settled";
  if (p.questionId === NEW_TARGET) return "Added by the client";
  // A decision, not a question the client was asked: "New for the brief: Delivery area".
  if (p.questionId.startsWith("D:")) return p.question.replace(/^Not in the brief yet: /, "New for the brief: ");
  return `answers “${p.question}”`;
}
