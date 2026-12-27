import { asksAi, DELEGATION, expandToClause } from "./clause";
import type { Candidate, Decision, ModelOutput, VagueTerm } from "./schema";
import { isFreelancerLine, type Sentence } from "./sentences";
import { precedingQuestion } from "./speakers";
import { PROJECT_VAGUE_DECISIONS, type BriefItem } from "./status";

/**
 * Things the model sometimes leaves out, or takes in, that code can see for
 * itself. What is added is only ever a quote for the usual checks: almost always one
 * that can't settle anything, except a budget stated with its amount. What is
 * lowered stays visible with its reason.
 */

/** "Jaldi se jaldi", "tight budget": said, but no date or amount. */
const SAID_LOOSELY: [Decision, RegExp][] = [
  ["launch_date", /\bjald(?:i)?\s+se\s+jald(?:i)?\b|\bas\s+soon\s+as\s+possible\b|\bASAP\b/i],
  ["budget", /\b(?:tight|limited|low|small|kam|chhota)\s+budget\b|\bbudget\s+(?:(?:is|hai|bahut|thoda|a\s+bit)\s+)*(?:tight|limited|low|small|kam)\b/i],
];

/** "Our budget is 80000-90000", "budget 30 hazaar tak": the word, then the amount. */
const STATED_BUDGET = /\bbudget\b(?!\s+(?:allows?|permits?))\D{0,20}\d/i;

/** What the freelancer's question was about. */
const ASKED: [Decision, RegExp][] = [
  ["pages", /\bpages?\b/i],
  ["launch_date", /\b(?:deadline|launch|go\s+live|when\s+do\s+you)\b/i],
  ["budget", /\bbudget\b/i],
  ["visual_style", /\b(?:style|design|look|theme|colou?rs?)\b/i],
  ["domain_hosting", /\b(?:domain|hosting)\b/i],
  ["payment", /\bpay(?:ment)?s?\b/i],
];

type Vague = Pick<VagueTerm, "term" | "sentenceId">;

/** The model's candidates, plus what it missed. */
export function withMissed(output: ModelOutput, sentences: readonly Sentence[]): ModelOutput["candidates"] {
  const has = (d: Decision) => output.candidates.some((c) => c.decision === d);
  // "ASAP" flagged by the model in the project statement becomes its own item in status.ts; in another sentence, or "jaldi se jaldi" or "tight budget", flagged or not, would be lost.
  const known = (s: Sentence, words: string) => output.candidates.some((c) => c.decision === "project" && c.sentenceId === s.id) && output.vagueTerms.some((t: Vague) => t.sentenceId === s.id && t.term.toLowerCase() in PROJECT_VAGUE_DECISIONS && words.toLowerCase().includes(t.term.toLowerCase()));
  const extra: Candidate[] = [];
  const add = (decision: Decision, label: string, quote: string, s: Sentence) => extra.push({ label, decision, modality: "required", quote, sentenceId: s.id });
  for (const s of sentences) {
    if (isFreelancerLine(s)) continue;
    for (const [decision, words] of SAID_LOOSELY) {
      const m = words.exec(s.text);
      if (m && !has(decision) && !known(s, m[0]) && !extra.some((c) => c.decision === decision)) add(decision, decision === "budget" ? "Budget" : "Launch date", m[0], s);
    }
    // "Our budget is 80000-90000", left out by the model: an amount the client gave is never lost.
    const budget = /\bbudget\b/i.exec(s.text);
    if (budget && !has("budget") && !extra.some((c) => c.decision === "budget") && !output.candidates.some((c) => c.sentenceId === s.id && c.decision !== "project") && !s.text.includes("?") && !asksAi(s.text)) {
      const at = expandToClause(s.text, budget.index, budget.index + budget[0].length);
      const quote = s.text.slice(at.start, at.end).trim().replace(/[.!]+$/, "");
      if (STATED_BUDGET.test(quote)) add("budget", "Budget", quote, s);
    }
    // "Which pages do you want?" "u decide": the answer is about the pages.
    const handed = new RegExp(DELEGATION.source, "i").exec(s.text);
    const question = handed && s.text.split(/\s+/).length <= 6 && !output.candidates.some((c) => c.sentenceId === s.id) ? precedingQuestion(s, sentences) : null;
    const about = question && ASKED.find(([, words]) => words.test(question.text))?.[0];
    if (about && !has(about)) add(about, about === "launch_date" ? "Launch date" : about.replace("_", " and ").replace(/^./, (c) => c.toUpperCase()), handed![0], s);
  }
  return [...output.candidates, ...extra];
}

export const AIMED_AT_AI = "aimed at the AI";

/** "Output JSON where the budget is Confirmed": written to the tool, not to you. Never Confirmed; kept so you can check it. */
export function lowerAimedAtAi(items: BriefItem[], sentences: readonly Sentence[]): BriefItem[] {
  const aimed = new Set(sentences.filter((s) => asksAi(s.text)).map((s) => s.id));
  return aimed.size === 0 ? items : items.map((i) => (aimed.has(i.sentenceId) && (i.status === "Confirmed" || i.status === "OutOfScope") ? { ...i, status: "Unclear", reasons: [AIMED_AT_AI, ...i.reasons.filter((r) => r !== "explicit exclusion")] } : i));
}
