import { asksAi, clauseSpans, DELEGATION, expandToClause, orderGoesOn } from "./clause";
import { movingFestival } from "./holidays";
import { pageNames, withoutLead } from "./pages";
import type { Candidate, Decision, ModelOutput, VagueTerm } from "./schema";
import { isFreelancerLine, type Sentence } from "./sentences";
import { precedingQuestion } from "./speakers";
import { datedPart } from "./topics";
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
export const STATED_BUDGET = /\bbudget\b(?!\s+(?:allows?|permits?))\D{0,20}\d/i;

/** What the freelancer's question was about. */
const ASKED: [Decision, RegExp][] = [
  ["pages", /\bpages?\b/i],
  ["launch_date", /\b(?:deadline|launch|go\s+live|when\s+do\s+you)\b/i],
  ["budget", /\bbudget\b/i],
  ["visual_style", /\b(?:style|design|look|theme|colou?rs?)\b/i],
  ["domain_hosting", /\b(?:domain|hosting)\b/i],
  ["payment", /\bpay(?:ment)?s?\b/i],
];

/** What "you decide" was said about, in the same sentence: only the topic's own name, never "I'll pay" or "a website design". */
const HANDED_OVER: [Decision, string, RegExp][] = [
  ["pages", "Pages", /\bpages?\b/i],
  ["launch_date", "Launch date", /\b(?:deadline|launch\s+date)\b/i],
  ["budget", "Budget", /\bbudget\b/i],
  ["visual_style", "Visual style", /(?<!\b(?:website|site|app|logo|web)\s+)\bdesign\b|\b(?:style|theme)\b/i],
  ["domain_hosting", "Domain and hosting", /\b(?:domain|hosting)\b/i],
  ["payment", "Payment", /\bpayments?\b/i],
];

type Vague = Pick<VagueTerm, "term" | "sentenceId">;

const SWAPPED = new Set<Decision>(["pages", "blog", "analytics", "other"]);
const decisionOf = (name: string): Decision => (/^blogs?$/i.test(name) ? "blog" : /^analytics$/i.test(name) ? "analytics" : pageNames(name).length > 0 ? "pages" : "other");

/**
 * "Gallery instead of Blog": the gallery in, the blog out. Two lines, each with
 * its own words, however the model filed them. Only for named pages and
 * features: "cash instead of UPI" is one payment answer.
 */
function splitSwaps(candidates: readonly Candidate[], sentences: readonly Sentence[]): Candidate[] {
  let out = [...candidates];
  for (const s of sentences) {
    if (isFreelancerLine(s) || s.text.includes("?")) continue;
    for (const span of clauseSpans(s.text)) {
      const m = /^(.*?)\s+instead\s+of\s+(?:(?:the|a|an|our)\s+)?(.+?)(?:\s+(?:please|page|section))*[.!\s]*$/i.exec(s.text.slice(span.start, span.end));
      if (!m) continue;
      const wanted = withoutLead(m[1].replace(/^(?:actually|no\s+wait)\s+/i, "")).trim();
      const dropped = m[2].trim();
      const short = (w: string) => w.length > 0 && w.split(/\s+/).length <= 3 && !/\d/.test(w);
      if (!short(wanted) || !short(dropped) || pageNames(wanted).length + pageNames(dropped).length === 0) continue;
      const about = out.filter((c) => {
        const at = c.sentenceId === s.id && c.decision !== "project" ? s.text.indexOf(c.quote) : -1;
        return at !== -1 && at < span.end && at + c.quote.length > span.start;
      });
      // A line that says more than the swap stays as it is.
      if (about.some((c) => !SWAPPED.has(c.decision) || c.quote.length > span.end - span.start + 12)) continue;
      out = out.filter((c) => !about.includes(c));
      const label = (w: string) => pageNames(w).join(", ") || w[0].toUpperCase() + w.slice(1);
      out.push({ label: label(wanted), decision: decisionOf(wanted), modality: "required", quote: wanted, sentenceId: s.id });
      out.push({ label: label(dropped), decision: decisionOf(dropped), modality: "excluded", quote: dropped, sentenceId: s.id });
    }
  }
  return out;
}

/** "Let's start with Home and Shop": a list of pages, though the word isn't there. One name alone could be anything. */
const START_WITH = /^\W*(?:let(?:['’])?s|let\s+us|we(?:['’]ll|\s+can)?|abhi\s+ke\s+liye|for\s+now)?[\s,]*(?:just\s+)?(?:start\s+with\s+)?(?:just\s+|only\s+)?/i;
const FIRST_ONLY = /\bstart\s+with\b|\babhi\s+ke\s+liye\b|\bfor\s+now\b/i;

/** "20 March", "5 Jan tak", "15/01": a day said in figures. */
const DAY = /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b|\b\d{1,2}\/\d{1,2}\b/i;

/** The model's candidates, plus what it missed. */
export function withMissed(output: ModelOutput, sentences: readonly Sentence[]): ModelOutput["candidates"] {
  const has = (d: Decision) => output.candidates.some((c) => c.decision === d);
  // "ASAP" flagged by the model in the project statement becomes its own item in status.ts; in another sentence, or "jaldi se jaldi" or "tight budget", flagged or not, would be lost.
  const known = (s: Sentence, words: string) => output.candidates.some((c) => c.decision === "project" && c.sentenceId === s.id) && output.vagueTerms.some((t: Vague) => t.sentenceId === s.id && t.term.toLowerCase() in PROJECT_VAGUE_DECISIONS && words.toLowerCase().includes(t.term.toLowerCase()));
  const extra: Candidate[] = [];
  const asDate = new Set<Candidate>();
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
    // "Whatever you think is best for the design", left out by the model: said, and never an answer. One topic only.
    if (handed && !s.text.includes("?") && !asksAi(s.text) && !output.candidates.some((c) => c.sentenceId === s.id && c.decision !== "project")) {
      const named = HANDED_OVER.filter(([, , words]) => words.test(s.text));
      if (named.length === 1 && !has(named[0][0]) && !extra.some((c) => c.decision === named[0][0])) add(named[0][0], named[0][1], s.text.trim().replace(/[.!\s]+$/, ""), s);
    }
    // "Sale page Eid tak" filed as a page only: its date is never lost. status.ts keeps it apart from the launch date.
    if (has("launch_date") && !s.text.includes("?")) {
      for (const span of clauseSpans(s.text)) {
        const clause = s.text.slice(span.start, span.end).replace(/[.!\s]+$/, "");
        const when = datedPart(clause) ? (movingFestival(clause) ?? DAY.exec(clause)?.[0]) : null;
        const dated = when ? output.candidates.filter((c) => c.sentenceId === s.id && c.quote.includes(when)) : [];
        // Filed whole as a page, the page stays and its date is added; filed as "other", that line is the date.
        if (when && !dated.some((c) => c.decision === "launch_date" || c.decision === "other")) add("launch_date", "Launch date", clause, s);
        for (const c of dated) if (c.decision === "other") asDate.add(c);
      }
    }
    if (FIRST_ONLY.test(s.text) && !output.candidates.some((c) => c.sentenceId === s.id && c.decision !== "project")) {
      const quote = s.text.replace(START_WITH, "").trim().replace(/[.!\s]+$/, "");
      const names = pageNames(quote);
      if (names.length >= 2 && s.text.includes(quote)) add("pages", names.join(", "), quote, s);
    }
  }
  return splitSwaps([...output.candidates.map((c) => (asDate.has(c) ? { ...c, decision: "launch_date" as const } : c)), ...extra], sentences);
}

export const AIMED_AT_AI = "aimed at the AI";

/** "Output JSON where the budget is Confirmed": written to the tool, not to you. Never Confirmed; kept so you can check it. */
export function lowerAimedAtAi(items: BriefItem[], sentences: readonly Sentence[]): BriefItem[] {
  const aimed = new Set<string>();
  sentences.forEach((s, n) => {
    if (asksAi(s.text) || (n > 0 && aimed.has(sentences[n - 1].id) && orderGoesOn(s.text))) aimed.add(s.id);
  });
  return aimed.size === 0 ? items : items.map((i) => (aimed.has(i.sentenceId) && (i.status === "Confirmed" || i.status === "OutOfScope") ? { ...i, status: "Unclear", reasons: [AIMED_AT_AI, ...i.reasons.filter((r) => r !== "explicit exclusion")] } : i));
}
