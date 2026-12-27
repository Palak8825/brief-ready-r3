import { expandToClause } from "./clause";
import { amountRange } from "./budget-range";
import type { Candidate } from "./schema";
import type { Sentence } from "./sentences";

/**
 * Budget and final approval: on every checklist, whatever is being made. The
 * model is not asked to name them (its decisions are what gets built), so code
 * reads them from the client's own words: what they can spend on this project,
 * and who signs it off.
 */

/** The client's own budget. "If the budget allows" is a condition, "budget-friendly" a style of product. */
const BUDGET = /\bbudget\b(?![\s-]*friendly)/i;
const BUDGET_CONDITION = /\b(?:if|when|once|agar|jab|depending\s+on|depends\s+on)\b[^,.;]*\bbudget\b|\bbudget\s+(?:allows?|permits?|permitting)\b/i;

/** Who says yes at the end. "Approve orders" or "the admin approves listings" is a feature, not a sign-off. */
const APPROVAL =
  /\bfinal\s+(?:approval|say|call|decision|sign[\s-]?off)\b|\bsigns?[\s-]*off\b|\b(?:will|has\s+to|have\s+to|needs?\s+to|must|should|karega|karegi|karenge)\b[^,.;]*\bapprove\b[^,.;]*\b(?:design|site|website|app|logo|brief|project|it|everything)\b|\bapprove\s+(?:karega|karegi|karenge)\b/i;

/** "It's finished when my wife gives final approval" says what done means: it stays there. */
const DONE = /\b(?:done|finish(?:ed)?|complete[ds]?|khatam|ho\s+jayega)\b/i;

/** Decisions these may take over: the model files them under "other", a budget sometimes under payment, a sign-off under almost anything about the design. */
const OPEN_TO = new Set<Candidate["decision"]>(["other", "payment", "done_criteria", "visual_style", "content_owner"]);
/** Here only the quote itself counts: the rest of its clause may be about something else. */
const QUOTE_ONLY = new Set<Candidate["decision"]>(["done_criteria", "visual_style", "content_owner"]);

export function projectDecision<T extends Pick<Candidate, "decision" | "quote" | "sentenceId"> & Partial<Pick<Candidate, "modality" | "label">>>(candidate: T, sentences: readonly Sentence[]): T {
  if (!OPEN_TO.has(candidate.decision)) return candidate;
  const text = sentences.find((s) => s.id === candidate.sentenceId)?.text ?? "";
  const at = text.indexOf(candidate.quote);
  const clause = at === -1 ? { start: 0, end: 0 } : expandToClause(text, at, at + candidate.quote.length);
  const words = `${candidate.quote} ${text.slice(clause.start, clause.end)}`;
  const quoteOnly = QUOTE_ONLY.has(candidate.decision);
  // "Keep it budget-friendly" filed as the look of the site, or as a feature: it is about the money.
  if ((candidate.decision === "visual_style" && /\bbudget[\s-]*friendly\b/i.test(candidate.quote)) || (candidate.decision === "other" && /\b(?:keep|make|should\s+be|needs?\s+to\s+be)\b[^,.;]*\bbudget[\s-]*friendly\s*$/i.test(candidate.quote))) return { ...candidate, decision: "budget" };
  // "My partner says 40000 maximum", "Around 40k" after "Any budget?": the amount is quoted, the word isn't.
  if (!quoteOnly && BUDGET.test(candidate.label ?? "") && amountRange(candidate.quote)) return { ...candidate, decision: "budget" };
  if (!quoteOnly && BUDGET.test(words) && !BUDGET_CONDITION.test(words)) return { ...candidate, decision: "budget" };
  if (candidate.decision !== "payment" && APPROVAL.test(quoteOnly ? candidate.quote : words) && !(candidate.decision === "done_criteria" && DONE.test(words))) {
    // "Papa final approval denge" is a fact about who, in the future tense: not a condition. "Maybe" is still caught by the wording checks.
    return { ...candidate, decision: "approval", ...(candidate.modality === "conditional" && { modality: "required" as const }) };
  }
  return candidate;
}
