/**
 * "From chat to brief" on the landing page: the built-in bakery example
 * played through, from the committed fixture (no model call). Every number and
 * quote here is computed from the example's real data, never typed in, so the
 * landing page can't drift from what the app does with the example.
 */
import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { buildBriefDocument } from "./brief-document";
import { decisionName } from "./copy";
import { EXAMPLE_REQUEST, SAMPLE_REPLY } from "./example";
import { precomputedAnalysis, precomputedMatch } from "./example-precomputed";
import { addMatchResult, applyReplyAction, EMPTY_REPLIES, matchContext, tourConflictAction, withReplies } from "./reply";
import type { AnalyzeResponse } from "./types";

export interface ExampleCounts {
  confirmed: number;
  unclear: number;
  missing: number;
  out: number;
}

export interface ExampleStory {
  analysis: AnalyzeResponse;
  counts: ExampleCounts;
  /** The checklist rows the client never mentioned. */
  missing: string[];
  /** Questions drafted, how many are ticked for the client message by default, and those questions. */
  questions: { drafted: number; ticked: number; texts: string[] };
  /** Updates the reply proposed, and how many "Accept all clear" takes in one click. */
  proposals: { total: number; clear: number };
  /** The update that contradicts the request: what the client said first, then in the reply. */
  change: { decision: string; before: { quote: string; sentenceId: string }; after: { quote: string; sentenceId: string } };
  /** The final brief after accepting the clear answers and "Use the reply" on the change. */
  brief: { settled: number; decisions: number; deliverables: number };
}

/** The counts the Review tab shows for an analysis. */
export function countsOf(a: AnalyzeResponse): ExampleCounts {
  const n = (status: string) => a.items.filter((i) => i.status === status).length;
  return { confirmed: n("Confirmed"), unclear: n("Unclear"), missing: a.checklist.filter((r) => r.state === "Missing").length, out: n("OutOfScope") };
}

/** The example run, or null when the committed fixture is stale (then the section isn't shown). */
export function exampleStory(): ExampleStory | null {
  const analysis = precomputedAnalysis(EXAMPLE_REQUEST);
  if (!analysis) return null;
  const doc = buildBriefDoc(analysis, EMPTY_EDITS);
  const ticked = doc.questions.filter((q) => q.included);
  const shown = new Map(doc.questions.map((q) => [q.id, q.text]));
  const matched = precomputedMatch(SAMPLE_REPLY, matchContext(analysis, (id) => shown.get(id)), 1);
  if (!matched) return null;
  const replies = addMatchResult(EMPTY_REPLIES, analysis, SAMPLE_REPLY, matched);
  const clear = applyReplyAction(replies, analysis, { type: "acceptClear" });
  const accepted = clear.proposals.filter((p) => p.state === "accepted").length;
  const action = tourConflictAction(clear, withReplies(analysis, clear));
  if (!action || action.type !== "useReply") return null;
  const used = applyReplyAction(clear, analysis, action);
  const proposal = used.proposals.find((p) => p.id === action.id)!;
  const earlier = analysis.items.find((i) => proposal.supersedes?.includes(i.id));
  if (!earlier) return null;

  const effective = withReplies(analysis, used);
  const final = buildBriefDocument({
    analysis: effective,
    doc: buildBriefDoc(effective, EMPTY_EDITS),
    edits: EMPTY_EDITS,
    title: "",
    date: new Date(0),
    replies: used,
  });
  return {
    analysis,
    counts: countsOf(analysis),
    missing: analysis.checklist.filter((r) => r.state === "Missing").map((r) => decisionName(r.decision)),
    questions: { drafted: doc.questions.length, ticked: ticked.length, texts: ticked.map((q) => q.text) },
    proposals: { total: replies.proposals.length, clear: accepted },
    change: {
      decision: decisionName(proposal.decision, earlier.label),
      before: { quote: earlier.quote, sentenceId: earlier.sentenceId },
      after: { quote: proposal.quote, sentenceId: proposal.sentenceId },
    },
    brief: { settled: final.settled.num, decisions: final.settled.den, deliverables: final.deliverables.length },
  };
}
