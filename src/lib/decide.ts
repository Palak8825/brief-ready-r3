import type { BriefEdits } from "./brief-doc";
import { buildChecklist } from "./checklist";
import { DECIDED_BY_YOU_REASON, isDelegatedReason, isLeftToYouReason } from "./clause";
import { typeOf } from "./project-type";
import { buildQuestions } from "./questions";
import type { BriefItem } from "./status";
import { suggestedValue } from "./suggestions";
import type { AnalyzeResponse } from "./types";

/**
 * "u decide", "no idea", "aap dekh lo": the client left the choice to you.
 * Their words are never accepted as the answer. You decide, the value is
 * marked as yours everywhere, and the client's words stay beside it.
 */

export const MAX_DECIDED_CHARS = 500;
export const cleanDecided = (text: string) => text.trim().replace(/\s+/g, " ").slice(0, MAX_DECIDED_CHARS);

/** An open item whose own words leave the choice to you. */
export const isLeftToYou = (i: Pick<BriefItem, "status" | "reasons">) => i.status === "Unclear" && i.reasons.some(isLeftToYouReason);

/** Of several such items, the one that says it best: "u decide" before "no idea". */
export const mostDelegated = <T extends Pick<BriefItem, "reasons">>(items: readonly T[]): T | undefined =>
  items.find((i) => i.reasons.some(isDelegatedReason)) ?? items.find((i) => i.reasons.some(isLeftToYouReason)) ?? items[0];

/** The item, settled with your value. The quote and its reasons stay: they say who chose, and why. */
export function decideItem(i: BriefItem, value: string): BriefItem {
  const decided: BriefItem = {
    ...i,
    status: "Confirmed",
    reasons: [DECIDED_BY_YOU_REASON, ...i.reasons.filter((r) => r !== "partial answer in reply")],
    decidedValue: value,
  };
  // Nothing dated or worded by the client is left to read as the value.
  delete decided.parsedDate;
  delete decided.launch;
  delete decided.fulfilment;
  return decided;
}

/**
 * "Decide for the client" on the original message, layered on the analysis:
 * the item is settled as yours, its question goes, and anything the choice
 * brings up (payment, once you add ordering) is asked.
 */
export function withDecided(analysis: AnalyzeResponse, edits: Pick<BriefEdits, "decided">): AnalyzeResponse {
  const chosen = new Map(
    analysis.items.flatMap((i): [string, string][] => {
      const value = cleanDecided(edits.decided?.[i.id] ?? "");
      return value && isLeftToYou(i) ? [[i.id, value]] : [];
    }),
  );
  if (chosen.size === 0) return analysis;
  const byDecision = new Map(analysis.items.filter((i) => chosen.has(i.id)).map((i) => [i.decision, i]));
  const items = analysis.items.map((i): BriefItem => {
    const value = chosen.get(i.id);
    if (value) return decideItem(i, value);
    // "No idea. You decide.": the same choice, said twice, is settled once.
    const by = byDecision.get(i.decision);
    return by && isLeftToYou(i) ? { ...i, status: "Superseded", supersededBy: by.id, reasons: [...i.reasons, DECIDED_BY_YOU_REASON] } : i;
  });
  return recompute(analysis, items, new Set(byDecision.keys()));
}

/**
 * The analysis with changed items: a new checklist, the questions about the
 * touched decisions dropped once they are settled, and a question for anything
 * the change brings up. Other questions keep their ids and your edits.
 */
export function recompute(analysis: AnalyzeResponse, items: BriefItem[], touched: ReadonlySet<string>): AnalyzeResponse {
  const { rows, coverage, resolution } = buildChecklist(items, typeOf(analysis));
  const settled = new Set(rows.filter((r) => r.state === "Settled").map((r) => r.decision as string));
  const before = new Set(analysis.checklist.filter((r) => r.state !== "Dormant").map((r) => r.decision));
  const kept = analysis.questions.filter((q) => !(q.decision && touched.has(q.decision) && settled.has(q.decision)));
  const added = buildQuestions(items, rows, analysis.sentences, typeOf(analysis), (d) => suggestedValue(analysis, d))
    .filter((q) => q.decision && !before.has(q.decision))
    .map((q) => ({ ...q, id: `N:${q.decision}`, defaultIncluded: true }));
  return { ...analysis, items, checklist: rows, coverage, resolution, questions: [...kept, ...added] };
}
