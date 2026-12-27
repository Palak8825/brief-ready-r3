import { assessItems, finishBrief } from "./brief";
import { clauseSpans, detectSignals, expandToClause } from "./clause";
import { decisionName } from "./copy";
import type { Decision, Modality, ModelOutput } from "./schema";
import { isFreelancerLine } from "./sentences";
import { splitRequest } from "./speakers";
import type { AnalyzeResponse } from "./types";

/**
 * The quick check: what the brief looks like when the AI can't be reached.
 * Keyword and date rules only, in this browser. They propose words exactly as
 * the client wrote them; the usual code then checks each one. Nothing is
 * Confirmed: these rules read words, not meaning, so everything they find
 * waits as Unclear until the full analysis runs. A plain "no" stays ruled out.
 */
type Rule = [Decision, RegExp];

const RULES: Rule[] = [
  ["launch_date", /\b(?:launch|go(?:es)?\s+live|live|deadline|ready\s+by|asap|urgent|jaldi)\b|\b(?:before|by|on)\s+(?:\d{1,2}|diwali|christmas|new\s+year|republic\s+day|holi|eid)\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\btak\b/i],
  ["visual_style", /\b(?:style|theme|look|looks|feel|vibe|modern|minimal|elegant|premium|classy|colou?rful|clean)\b/i],
  ["online_ordering", /\b(?:order(?:s|ing)?\s+online|online\s+(?:order|store|shop|booking)\w*|buy\s+online|e-?commerce)\b/i],
  ["payment", /\b(?:pay|payments?|upi|cod|cash|razorpay|cashfree|paytm|cards?\s+payment|net\s*banking)\b/i],
  ["pages", /\bpages?\b|\b(?:home|about(?:\s+us)?|menu|gallery|contact|services)\s*,\s*\w+/i],
  ["domain_hosting", /\b(?:domain|hosting)\b/i],
  ["content_owner", /\b(?:photos?|pictures?|images|content|text)\b[^.]*\b(?:send|give|provide|share|dunga|dungi|denge|write|have)\b|\b(?:send|give|provide|share|write)\b[^.]*\b(?:photos?|pictures?|images|content|text)\b/i],
  ["delivery_area", /\bdeliver\w*\s+(?:to|in|within|only)\b/i],
  ["blog", /\bblogs?\b/i],
  ["analytics", /\banalytics\b/i],
];
/** What the project is ("I need a website"), when a clause says nothing else. */
const PROJECT = /\b(?:web\s?site|web\s?page|site|web\s?app|online\s+(?:store|shop))\b/i;

/** Words that say little on their own, wherever they are: they can only lower a status. */
const VAGUE = /\b(?:asap|soon|jaldi|urgent|modern|nice|good|simple|clean|premium|professional|elegant|classy|unique|calm|attractive)\b/gi;

function modalityOf(sentence: string, start: number, end: number): Modality {
  const s = detectSignals(sentence, expandToClause(sentence, start, end));
  return s.strongNegative ? "excluded" : s.weakNegative ? "weak_negative" : s.tentative ? "tentative" : s.conditional ? "conditional" : "required";
}

/** The brief from rules alone; null when they recognise nothing (then the plain error is more honest). */
export function quickCheck(text: string, now: Date = new Date(), you: string | null = null): AnalyzeResponse | null {
  const started = performance.now();
  const { sentences, chat } = splitRequest(text, you);
  const output: ModelOutput = { candidates: [], vagueTerms: [] };
  let project = false;
  for (const s of sentences) {
    if (isFreelancerLine(s)) continue;
    const spans = clauseSpans(s.text).map((c) => ({ ...c, found: RULES.filter(([, words]) => words.test(s.text.slice(c.start, c.end))).map(([d]) => d) }));
    for (const [n, { start, end: clauseEnd, found }] of spans.entries()) {
      // "Pages: home, services, gallery": the list runs on until something else is said.
      let end = clauseEnd;
      if (found.includes("pages")) for (const next of spans.slice(n + 1)) if (next.found.length === 0) end = next.end; else break;
      const quote = s.text.slice(start, end).trim().replace(/[.!?]+$/, "");
      if (!/[\p{L}\p{N}]/u.test(quote)) continue;
      const at = s.text.indexOf(quote, start);
      if (!project && found.length === 0 && PROJECT.test(quote)) {
        project = true;
        output.candidates.push({ label: quote, decision: "project", modality: "required", quote, sentenceId: s.id });
      }
      for (const decision of found) output.candidates.push({ label: decisionName(decision), decision, modality: modalityOf(s.text, at, at + quote.length), quote, sentenceId: s.id });
    }
    for (const m of s.text.matchAll(VAGUE)) output.vagueTerms.push({ term: m[0], sentenceId: s.id });
  }
  if (output.candidates.length === 0) return null;
  const assessed = assessItems(text, sentences, output, now);
  const items = assessed.items.map((i) => (i.status === "Confirmed" ? { ...i, status: "Unclear" as const, reasons: [...i.reasons, "not reviewed"] } : i));
  return {
    sentences,
    ...(chat && { chat }),
    ...finishBrief({ ...assessed, items }, sentences),
    meta: { model: "none (keyword and date rules)", ms: Math.round(performance.now() - started), reviewMs: null, reviewStatus: "failed", quick: true },
  };
}
