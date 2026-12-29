import { almostAlone, amountsIn, datesIn, WHOLE_DATE, WHOLE_PRICE } from "./amounts";
import { clauseSpans, type Span } from "./clause";
import { passagesOf, type MatchQuestion, type MatchResult } from "./reply";
import { verifyMatches, type MatchOutput } from "./reply-verify";
import { isFreelancerLine } from "./sentences";

/**
 * After the agreement, money and dates are never missed: any amount, date or
 * holiday in the client's message becomes a change request, even when the AI
 * doesn't place it. Rules only, no AI. A line that turns out to ask for nothing
 * costs you one press of "Not doing this"; a missed one could cost the project.
 */

export { statesAmount, statesDate, statesTerm } from "./amounts";

/**
 * The match with every amount and date in it: one the AI already quoted stays
 * as it is; for the others the client's clause goes through the same quote and
 * wording checks as an AI match. `byCode` marks them on the card.
 */
export function withStatedTerms(reply: string, matched: MatchResult, questions: readonly MatchQuestion[], now: Date = new Date()): MatchResult {
  const quoted = matched.proposals.flatMap((p) => passagesOf(p).map((x) => x.offsets));
  const missed: MatchOutput["matches"] = [];
  for (const s of matched.sentences) {
    if (isFreelancerLine(s)) continue;
    for (const span of clauseSpans(s.text)) {
      const clause = s.text.slice(span.start, span.end);
      const at = s.start + span.start;
      const open = (t: Span) => !quoted.some((q) => q.start < at + t.end && at + t.start < q.end);
      const amounts = amountsIn(clause);
      const dates = datesIn(clause);
      const add = (decision: "budget" | "launch_date" | "other", label: string) => {
        const target = questions.find((q) => q.decision === decision && (decision !== "other" || q.isNew)) ?? questions.find((q) => q.isNew);
        if (!target) return;
        missed.push({ questionId: target.id, sentenceId: s.id, quote: clause, answer: clause, label: target.isNew ? clause.replace(/[\s.!?]+$/, "") : label, modality: "required", status: "clear", contradicts: false, vagueTerms: [], kind: "answers" });
      };
      const price = amounts.some(open) && (WHOLE_PRICE.test(clause) || almostAlone(clause, amounts));
      const day = dates.some(open) && (WHOLE_DATE.test(clause) || almostAlone(clause, dates));
      if (price) add("budget", "Budget");
      if (day) add("launch_date", "Launch date");
      // Money or a day for something else: "₹500 extra for delivery", "we are closed on 26 January".
      if (!price && !day && (amounts.some(open) || dates.some(open))) add("other", "");
    }
  }
  if (missed.length === 0) return matched;
  const found = verifyMatches(reply, matched.sentences, { matches: missed }, questions, now).proposals;
  const answered = new Set(found.map((p) => p.questionId));
  return {
    ...matched,
    proposals: [...matched.proposals, ...found.map((p) => ({ ...p, byCode: true }))],
    unanswered: matched.unanswered.filter((id) => !answered.has(id)),
    ...(matched.none && { none: matched.none.filter((id) => !found.some((p) => passagesOf(p).some((x) => x.sentenceId === id))) }),
  };
}
