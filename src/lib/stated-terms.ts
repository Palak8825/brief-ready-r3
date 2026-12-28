import { clauseSpans, type Span } from "./clause";
import { DAY_NAMES } from "./holidays";
import { passagesOf, type MatchQuestion, type MatchResult } from "./reply";
import { verifyMatches, type MatchOutput } from "./reply-verify";
import { isFreelancerLine } from "./sentences";

/**
 * After the agreement, money and dates are never missed: any amount, date or
 * holiday in the client's message becomes a change request, even when the AI
 * doesn't place it. Rules only, no AI. A line that turns out to ask for nothing
 * costs you one press of "Not doing this"; a missed one could cost the project.
 */

const COUNT = "ek|do|teen|chaa?r|paa?nch|das|bees|pachc?h?ees|tees|pachaas|sau|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|a|half";
const UNIT = String.raw`k|thousand|hazaa?r|lakhs?|lacs?|crores?|cr`;
const AMOUNTS: readonly RegExp[] = [
  /(?:₹|\b(?:rs|inr)\b\.?)\s*\d[\d,.]*(?:\s*(?:k|thousand|hazaa?r|lakhs?|lacs?|crores?|cr|l)\b)?/gi,
  new RegExp(String.raw`\b\d[\d,.]*\s*(?:-\s*\d[\d,.]*\s*)?(?:${UNIT}|rupees?|rupaye?|rs|bucks)\b`, "gi"),
  new RegExp(String.raw`\b(?:(?:${COUNT})\s+)+(?:thousand|hazaa?r|lakhs?|lacs?|crores?)\b`, "gi"),
  /\bbudget\b\D{0,24}\d[\d,.]*/gi,
  // "make it 25000", "18,500": never a year, and never part of a phone number.
  /(?<![\d+/.:-]|\d\s)(?!(?:19|20)\d\d\b)(?:\d{1,3}(?:,\d{2,3})+|\d{4,7})(?![\d/:]|[\s-]?\d)/g,
];

const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
/** Every word but "may" and "march", which are also verbs. */
const PLAIN_MONTH = "january|february|april|june|july|august|september|october|november|december";
const DAY = String.raw`\d{1,2}(?:st|nd|rd|th)?`;
const DATES: readonly RegExp[] = [
  new RegExp(String.raw`\b${DAY}\s*(?:of\s+)?(?:${MONTH})\b`, "gi"),
  new RegExp(String.raw`\b(?:${MONTH})\.?\s+${DAY}\b(?!\s*(?:${UNIT}|pages?|photos?)\b)`, "gi"),
  new RegExp(String.raw`\b(?:by|before|in|till|until|from|early|mid|late|end\s+of|start\s+of|this|next)[\s-]+(?:the\s+)?(?:${MONTH})\b`, "gi"),
  new RegExp(String.raw`\b(?:${MONTH})\s+(?:tak|mein|me|ko|se\s+p[ea]?h[ea]?le)\b`, "gi"),
  new RegExp(String.raw`\b(?:${PLAIN_MONTH})\b`, "gi"),
  new RegExp(String.raw`\b(?:${DAY_NAMES})\b`, "gi"),
  // 10/1, 10-01-2027. "24/7" is not a day.
  /(?<![\d/.-])(?!24\/7\b)(?:0?[1-9]|[12]\d|3[01])(?:\/(?:0?[1-9]|1[0-2])(?:\/(?:20)?\d\d)?|([-.])(?:0?[1-9]|1[0-2])\1(?:20)?\d\d)(?![\d/.-]\d|\d)/g,
  /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(?:tomorrow|day\s+after|kal\s+tak|parso|weekend)\b/gi,
  /\b(?:next|this|agle|is)\s+(?:week|month|year|hafte|mahine)\b|\bQ[1-4]\b/gi,
  /\b(?:by|on|before|till)\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)\b|\bthe\s+\d{1,2}(?:st|nd|rd|th)\b|\b\d{1,2}\s+tar(?:ee|i)kh\b/gi,
  /\b(?:in|within|after|about|around)\s+(?:\d{1,3}|an?|one|two|three|four|five|six|ten)(?:\s*-\s*\d{1,3})?\s+(?:more\s+)?(?:days?|weeks?|months?)\b/gi,
  /\b(?:\d{1,3}|ek|do|teen|chaa?r|paa?nch|das)\s+(?:din|dinon|hafte|mahine)\b/gi,
];

const find = (rules: readonly RegExp[], text: string): Span[] => rules.flatMap((re) => [...text.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length })));
const amountsIn = (text: string) => find(AMOUNTS, text);
const datesIn = (text: string) => find(DATES, text).filter((d) => !amountsIn(text).some((a) => a.start < d.end && d.start < a.end));

/** Names an amount of money, or a date or holiday. */
export const statesAmount = (text: string) => amountsIn(text).length > 0;
export const statesDate = (text: string) => datesIn(text).length > 0;
export const statesTerm = (text: string) => statesAmount(text) || statesDate(text);

/** About the whole job's price: "budget", "total", "do it in 20k", or the amount almost alone. */
const WHOLE_PRICE = /\bbudget\b|\btotal\b|\boverall\b|\bafford\b|\bspend\b|\bkharch\w*|\b(?:do|finish|manage|make|complete)\s+(?:it|this|everything|the\s+whole\s+thing)\s+(?:in|for|within|under)\b/i;
/** About when the whole thing is ready. A date for one part ("sale page 20 March tak") is sorted out by the usual checks. */
const WHOLE_DATE = /\b(?:launch|live|ready|deadline|deliver(?:ed)?|finish(?:ed)?|complete[d]?|done|do\s+it|make\s+it|need\s+it|want\s+it|chahiye|shift|move|postpone|prepone)\b/i;
const FILLER = /\b(?:by|on|before|till|until|tak|please|pls|na|ok|okay|and|aur|but|only|just|now|is|it|its|it['’]s|around|about|max|maximum|sirf|hai|actually|sorry|the|se|pehle|ko|mein|instead)\b/gi;
/** What is left of the clause without the amount or date: "only 20k now" → nothing. */
function almostAlone(text: string, terms: readonly Span[]): boolean {
  const rest = [...text].map((c, i) => (terms.some((t) => i >= t.start && i < t.end) ? " " : c)).join("");
  return (rest.replace(FILLER, " ").match(/\p{L}+/gu) ?? []).length === 0;
}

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
