import type { DecisionKey, DecisionRow } from "./brief-document";
import { formatDay } from "./briefs";
import type { ConfirmationState } from "./confirmation";
import { sourceLabel } from "./conversation";
import type { Sentence } from "./sentences";
import { primaryReason, reasonLabel } from "./copy";
import { passagesOf, type Proposal, type ReplyState } from "./reply";
import { NAMED_DAY_REASON, NEW_YEAR_REASON, type BriefItem } from "./status";
import type { AnalyzeResponse } from "./types";

/**
 * How one decision got to its value: every quote about it, in order, with what
 * happened to it, then the client's confirmation from the link. Derived from
 * the saved brief on every render; nothing here is stored. A date is shown
 * only where a time was saved.
 */
export interface TimelineStep {
  /** "3 Dec 2026"; absent when no time was saved. */
  date?: string;
  /** "V1", "SS3·L1", "R2", "link", "you". */
  source: string;
  /** The client's exact words. */
  quote?: string;
  /** What the brief says after this step (the link's confirmation, your own value). */
  value?: string;
  note: string;
  /** Replaced by a later statement: struck through. */
  replaced?: boolean;
  /** The client confirmed it. */
  confirmed?: boolean;
}

export interface DecisionTimeline {
  key: DecisionKey;
  name: string;
  steps: TimelineStep[];
}

export interface TimelineInput {
  /** The analysis with everything applied. */
  analysis: AnalyzeResponse;
  rows: readonly DecisionRow[];
  /** The request's and the replies' sentences, for "V1" and "SS2·L3" (default: the request's). */
  named?: readonly Pick<Sentence, "id" | "source">[];
  replies: Pick<ReplyState, "proposals" | "times">;
  confirmation?: Pick<ConfirmationState, "shares" | "replies" | "changes">;
  /** When the request was analysed, and when the last reply came (older briefs saved only this one). */
  createdAt?: string;
  lastReplyAt?: string;
}

const decisionOf = (key: DecisionKey) => (key === "fulfilment" ? "fulfilment" : key);
const inRow = (decision: string, key: DecisionKey) => decision === decisionOf(key) || (key === "online_ordering" && decision === "fulfilment") || (key === "fulfilment" && decision === "online_ordering");
const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const isDate = (r: string) => r.startsWith(`${NAMED_DAY_REASON}: `) || r.startsWith(`${NEW_YEAR_REASON}: `);

/** Why the words were not enough on their own ("vague", "tentative"), without the bookkeeping codes. */
function doubt(item: BriefItem): string | null {
  const codes = item.reasons.filter((r) => !/^(?:stated as |corrected by|clarified by|changed by|updated by|restated in|you chose|settled by you|decided by you|explicit exclusion|named day|relative deadline: "|milestone condition)/.test(r));
  if (codes.some((r) => r.startsWith('vague: "'))) return "vague";
  const main = primaryReason(codes);
  return main ? lowerFirst(main) : null;
}

export function buildTimelines(input: TimelineInput): DecisionTimeline[] {
  const { analysis, rows, replies, confirmation } = input;
  const label = (id: string) => sourceLabel(input.named ?? analysis.sentences, id);
  const byId = new Map(analysis.items.map((i) => [i.id, i]));
  const roundOf = new Map(replies.proposals.flatMap((p) => passagesOf(p).map((x) => [x.sentenceId, p.round] as const)));
  const rounds = Math.max(0, ...replies.proposals.map((p) => p.round));
  const replyDay = (round: number) => {
    const at = replies.times?.[round - 1] || confirmation?.replies.find((r) => r.round === round)?.receivedAt || (round === rounds ? input.lastReplyAt : undefined);
    return at ? formatDay(at) : undefined;
  };
  const dated = (sentenceId: string) => (sentenceId.startsWith("R") ? replyDay(roundOf.get(sentenceId) ?? 0) : input.createdAt ? formatDay(input.createdAt) : undefined);
  /** Order: the request, then each reply; inside one, where the words are. */
  const place = (sentenceId: string, start = 0) => (sentenceId.startsWith("R") ? (roundOf.get(sentenceId) ?? 1) * 1e7 : 0) + start;

  const itemNote = (item: BriefItem): { note: string; replaced?: boolean } => {
    if (item.status === "Superseded") {
      const by = item.supersededBy ? byId.get(item.supersededBy) : undefined;
      const chosen = item.reasons.some((r) => r.startsWith("you chose "));
      const why = doubt(item);
      return { replaced: true, note: [chosen ? null : why, by ? `${chosen ? "you chose" : "replaced by"} ${label(by.sentenceId)}` : "replaced"].filter(Boolean).join(", ") };
    }
    if (item.decidedValue) return { note: `left to you; you decided: ${item.decidedValue}` };
    const day = item.reasons.find(isDate);
    const why = doubt(item);
    if (item.settledByYou) return { note: [why, "settled by you"].filter(Boolean).join(", ") };
    if (item.status === "OutOfScope") return { note: "ruled out by the client" };
    if (item.status === "Unclear") return { note: why ?? "still unclear" };
    if (day) return { note: `date rule: ${reasonLabel(day)}` };
    return { note: item.fromReply ? "accepted by you" : "stated clearly" };
  };

  const atClient = new Set(confirmation?.changes?.filter((c) => c.state === "sent").map((c) => c.proposalId));
  /** A reply you didn't take: the words stay in the story. */
  const turnedDown = (p: Proposal): string | null => (p.state === "kept_original" ? "you kept the original" : p.state === "rejected" ? "rejected by you" : p.state === "pending" ? (atClient.has(p.id) ? "with the client, as a change request" : "waiting for you") : p.state === "kept_open" ? "kept open" : p.state === "confirms" && !p.confirmation ? "says the same again" : null);

  return rows.flatMap((row): DecisionTimeline[] => {
    if (row.key.startsWith("suggestion:")) return [];
    const steps: { at: number; step: TimelineStep }[] = [];
    const itemIds = new Set<string>();
    const seen = new Set<string>();
    const add = (sentenceId: string, quote: string, start: number | undefined, rest: Pick<TimelineStep, "note" | "replaced">) => {
      const key = `${sentenceId} ${quote}`;
      if (seen.has(key)) return;
      seen.add(key);
      const date = dated(sentenceId);
      steps.push({ at: place(sentenceId, start), step: { ...(date && { date }), source: label(sentenceId), quote, ...rest } });
    };
    for (const item of analysis.items) {
      if (item.status === "Rejected" || !inRow(item.decision, row.key)) continue;
      // Pickup or delivery is a part of ordering: only what says so belongs to its row.
      if (row.key === "fulfilment" && item.decision !== "fulfilment" && !item.fulfilment?.length) continue;
      itemIds.add(item.id);
      add(item.sentenceId, item.quote, item.offsets?.start, itemNote(item));
      for (const again of item.also ?? []) add(again.sentenceId, again.quote, again.offsets?.start, { note: again.adds ? "adds to it" : "says the same again" });
    }
    for (const p of replies.proposals) {
      const note = turnedDown(p);
      if (note && inRow(p.decision, row.key)) for (const x of passagesOf(p)) add(x.sentenceId, x.quote, x.offsets.start, { note });
    }

    const last = (at: number) => Math.max(0, ...steps.filter((s) => s.step.quote).map((s) => s.at)) <= at;
    for (const reply of confirmation?.replies ?? []) {
      const refs = confirmation!.shares.find((s) => s.version === reply.version)?.refs ?? [];
      const said = refs.find((r) => reply.confirmed.includes(r.id) && (r.kind === "row" ? r.decision === row.key : r.itemIds.some((id) => itemIds.has(id))));
      if (!said) continue;
      const at = reply.round * 1e7 + 9e6;
      steps.push({
        at,
        step: {
          date: formatDay(reply.receivedAt),
          source: "link",
          // The value only while it is still what they confirmed.
          ...(last(at) && !reply.mismatch && row.value && row.status !== "Set by you" && { value: row.value }),
          note: `confirmed by client${reply.name ? ` (${reply.name})` : ""}`,
          confirmed: true,
        },
      });
    }
    if (row.status === "Set by you" && row.value) steps.push({ at: 1e12, step: { source: "you", value: row.value, note: "set by you" } });
    if (steps.length === 0) return [];
    return [{ key: row.key, name: row.name, steps: steps.sort((a, b) => a.at - b.at).map((s) => s.step) }];
  });
}

/** Two or more things were said about it: the ones worth a line in a printed brief. */
export const changedTimelines = (all: readonly DecisionTimeline[]) => all.filter((t) => t.steps.filter((s) => s.quote).length > 1);

/** "3 Dec 2026 · V1 “ASAP chahiye”: vague, replaced by SS3". */
export function stepLine(s: TimelineStep): string {
  const where = [s.date, s.source].filter(Boolean).join(" · ");
  const what = s.quote ? ` “${s.quote}”` : s.value ? ` ${s.value}` : "";
  return `${where}${what}: ${s.confirmed ? "✓ " : ""}${s.note}`;
}
