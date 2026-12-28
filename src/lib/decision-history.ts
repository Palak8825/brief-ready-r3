import { recordLine } from "./agreement";
import type { SavedBrief } from "./briefs";
import type { ConfirmReplyRecord } from "./confirmation";
import { decisionName } from "./copy";
import { passagesOf, type Proposal, type ReplyState } from "./reply";

/**
 * Decision history: how the brief got to where it is, read from what is
 * already saved (the brief's timestamps and its reply state). Read-only and
 * derived: nothing here is stored, and nothing in the brief or its exports
 * depends on it. A date is shown only where a timestamp exists; otherwise
 * the list gives order only.
 */

/** What happened to one proposed update, from its ProposalState (and the flags an accept leaves). */
export type HistoryOutcome = "accepted" | "settled_by_you" | "decided_by_you" | "conflict_resolved" | "confirms" | "rejected" | "kept_open" | "pending";

/** Group order within a reply, and each group's heading. */
export const OUTCOME_ORDER: readonly HistoryOutcome[] = ["accepted", "settled_by_you", "decided_by_you", "conflict_resolved", "confirms", "rejected", "kept_open", "pending"];
export const OUTCOME_TITLE: Record<HistoryOutcome, string> = {
  accepted: "Accepted",
  settled_by_you: "Settled by you",
  decided_by_you: "Decided by you",
  conflict_resolved: "Conflicts resolved",
  confirms: "Confirms the brief",
  rejected: "Rejected",
  kept_open: "Kept open",
  pending: "Still pending",
};

export interface HistoryItem {
  proposalId: string;
  /** The decision's name ("Launch date"); for "other", the update's own label. */
  decision: string;
  /** The client's words in the reply, each with its sentence id (R1…). */
  quotes: { sentenceId: string; /** "V2", "SS4·L2": shown instead of the R-number. */ source?: string; quote: string }[];
  /** A resolved conflict: which side you kept. */
  side?: "used the reply" | "kept the original";
}

export interface HistoryGroup {
  outcome: HistoryOutcome;
  title: string;
  items: HistoryItem[];
}

export type HistoryEntry =
  | { kind: "analysed"; title: string; at: string }
  | { kind: "copied"; title: string; at: string }
  /** The client's message said two things and you picked one; or you took a decision back. */
  | { kind: "choice" | "undone"; title: string; at: string }
  /** The agreement record: the client confirmed a version through the link. */
  | { kind: "confirmed"; title: string; round: number; at: string }
  /** `at`: only the last reply has a timestamp (lastReplyAt). */
  | { kind: "reply"; title: string; round: number; at?: string; groups: HistoryGroup[] };

export interface DecisionHistory {
  entries: HistoryEntry[];
  /** Updates you accepted across all replies, and your own choices (the count beside the heading). */
  decisions: number;
  replies: number;
}

export type HistoryBrief = Pick<SavedBrief, "createdAt" | "messageCopiedAt" | "lastReplyAt">;

/**
 * An accept is read through the flags it leaves: "Accept anyway" sets settledByYou,
 * "Use the reply" sets supersedes. Undo clears both and sets pending, so an undone
 * accept reads as pending again.
 */
export function outcomeOf(p: Pick<Proposal, "state" | "settledByYou" | "decidedValue" | "supersedes">): { outcome: HistoryOutcome; side?: HistoryItem["side"] } {
  switch (p.state) {
    case "accepted":
      if (p.decidedValue) return { outcome: "decided_by_you" };
      if (p.settledByYou) return { outcome: "settled_by_you" };
      if (p.supersedes?.length) return { outcome: "conflict_resolved", side: "used the reply" };
      return { outcome: "accepted" };
    case "kept_original":
      return { outcome: "conflict_resolved", side: "kept the original" };
    case "confirms":
    case "rejected":
    case "kept_open":
    case "pending":
      return { outcome: p.state };
  }
}

/**
 * One quote per reply sentence. Several passages in one sentence ("home", "menu", "contact")
 * become the client's exact words that span them ("home, menu, contact"), cut from the
 * saved sentence by the passages' offsets; never words joined by us.
 */
function quotesOf(p: Proposal, sentences: ReplyState["sentences"]): HistoryItem["quotes"] {
  const bySentence = new Map<string, ReturnType<typeof passagesOf>>();
  for (const x of passagesOf(p)) bySentence.set(x.sentenceId, [...(bySentence.get(x.sentenceId) ?? []), x]);
  return [...bySentence].map(([sentenceId, xs]) => {
    const s = sentences.find((y) => y.id === sentenceId);
    if (xs.length === 1 || !s) return { sentenceId, ...(s?.source && { source: s.source }), quote: xs[0].quote };
    const start = Math.min(...xs.map((x) => x.offsets.start));
    const end = Math.max(...xs.map((x) => x.offsets.end));
    const span = s.text.slice(start - s.start, end - s.start);
    // Offsets outside the sentence (should not happen): the first passage's own words.
    return { sentenceId, ...(s.source && { source: s.source }), quote: start >= s.start && end <= s.end && span ? span : xs[0].quote };
  });
}

function groupsOf(proposals: readonly Proposal[], sentences: ReplyState["sentences"]): HistoryGroup[] {
  const by = new Map<HistoryOutcome, HistoryItem[]>();
  for (const p of proposals) {
    const { outcome, side } = outcomeOf(p);
    const item: HistoryItem = {
      proposalId: p.id,
      decision: decisionName(p.decision, p.label),
      quotes: quotesOf(p, sentences),
      ...(side && { side }),
    };
    by.set(outcome, [...(by.get(outcome) ?? []), item]);
  }
  return OUTCOME_ORDER.filter((o) => by.has(o)).map((o) => ({ outcome: o, title: OUTCOME_TITLE[o], items: by.get(o)! }));
}

/**
 * Request analysed, questions copied, then each reply with its proposed updates
 * grouped by outcome. messageCopiedAt is the last copy: when it is later than
 * the last reply, it is listed after that reply; otherwise it follows the analysis.
 * Change requests after the agreement are listed as they were sent and answered.
 * A reply from the confirmation link is followed by its agreement record.
 */
export function buildDecisionHistory(brief: HistoryBrief, replies: ReplyState, confirmations: readonly ConfirmReplyRecord[] = [], choices: readonly { title: string; at: string }[] = [], changes: readonly { title: string; at: string }[] = []): DecisionHistory {
  const rounds = replies.texts.length;
  const replyEntries: HistoryEntry[] = Array.from({ length: rounds }, (_, i): HistoryEntry[] => {
    const round = i + 1;
    const last = round === rounds;
    const records = confirmations.filter((c) => c.round === round && c.appliedVersion !== undefined);
    const matched: HistoryEntry = {
      kind: "reply",
      title: `Reply ${round} matched`,
      round,
      ...((replies.times?.[i] || (last && brief.lastReplyAt)) && { at: replies.times?.[i] || brief.lastReplyAt }),
      groups: groupsOf(
        replies.proposals.filter((p) => p.round === round),
        replies.sentences,
      ),
    };
    return [matched, ...records.map((c): HistoryEntry => ({ kind: "confirmed", title: recordLine(c, replies), round, at: c.receivedAt }))];
  }).flat();
  const analysed: HistoryEntry = { kind: "analysed", title: "Request analysed", at: brief.createdAt };
  const copied: HistoryEntry[] = brief.messageCopiedAt ? [{ kind: "copied", title: "Questions copied for the client", at: brief.messageCopiedAt }] : [];
  const copiedAfterLastReply = Boolean(brief.messageCopiedAt && brief.lastReplyAt && rounds > 0 && brief.messageCopiedAt > brief.lastReplyAt);
  const ordered = copiedAfterLastReply ? [analysed, ...replyEntries, ...copied] : [analysed, ...copied, ...replyEntries];
  const mine: HistoryEntry[] = [...[...choices, ...changes].map(({ title, at }): HistoryEntry => ({ kind: "choice", title, at })), ...(replies.undone ?? []).map((u): HistoryEntry => ({ kind: "undone", title: `Taken back · ${u.label}`, at: u.at }))];
  // Each goes after the last thing known to have happened before it.
  const entries = [...ordered];
  for (const m of mine.sort((a, b) => a.at!.localeCompare(b.at!))) {
    const after = entries.findLastIndex((e) => e.at !== undefined && e.at <= m.at!);
    entries.splice(after === -1 ? entries.length : after + 1, 0, m);
  }
  return { entries, decisions: replies.proposals.filter((p) => p.state === "accepted").length + choices.length, replies: rounds };
}
