/**
 * "From chat to agreement" on the landing page: the built-in bakery example
 * played through, from the committed fixture (no model call). Every number and
 * quote here is computed from the example's real data, never typed in, so the
 * landing page can't drift from what the app does with the example.
 */
import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { parseConfirmationReply } from "./confirmation";
import { decisionName } from "./copy";
import { EXAMPLE_REQUEST } from "./example";
import { precomputedAnalysis } from "./example-precomputed";
import { confirmationDemo } from "./judge-demo";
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
  /** The sample client's reply from the confirmation link: each item (and whether it is ruled out), and their note where they want a change. */
  confirmation: { label: string; out: boolean; note: string | null }[];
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
  const demo = confirmationDemo(analysis);
  const reply = parseConfirmationReply(demo.replyText);
  if (!reply) return null;
  return {
    analysis,
    counts: countsOf(analysis),
    missing: analysis.checklist.filter((r) => r.state === "Missing").map((r) => decisionName(r.decision)),
    questions: { drafted: doc.questions.length, ticked: ticked.length, texts: ticked.map((q) => q.text) },
    confirmation: reply.lines.map(({ id, label, note }) => ({ label, out: demo.items.find((i) => i.id === id)?.status === "OutOfScope", note })),
  };
}
