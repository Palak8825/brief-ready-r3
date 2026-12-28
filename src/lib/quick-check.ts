import { assessItems, finishBrief } from "./brief";
import { clauseSpans, detectSignals, expandToClause } from "./clause";
import { decisionName } from "./copy";
import { detectProjectType, namesProject, type ProjectType } from "./project-type";
import type { Decision, Modality, ModelOutput } from "./schema";
import { isFreelancerLine } from "./sentences";
import { isBareAnswer, precedingQuestion, splitRequest } from "./speakers";
import { pageNames } from "./pages";
import { siteLanguages } from "./topics";
import type { AnalyzeResponse } from "./types";

/**
 * The quick check: what the brief looks like when the AI can't be reached.
 * Keyword and date rules only, in this browser. They propose words exactly as
 * the client wrote them; the usual code then checks each one. Nothing is
 * Confirmed: these rules read words, not meaning, so everything they find
 * waits as Unclear until the full analysis runs. A plain "no" stays ruled out.
 */
type Rule = [Decision, RegExp];

const COMMON: Rule[] = [
  ["budget", /\bbudget\b|₹\s*\d|\b(?:rs|inr)\.?\s*\d|\b\d+\s*(?:k|lakhs?|hazaa?r)\b/i],
  ["launch_date", /\b(?:launch|go(?:es)?\s+live|live|deadline|ready\s+by|asap|urgent|jaldi)\b|\b(?:before|by|on)\s+(?:\d{1,2}|diwali|christmas|new\s+year|republic\s+day|holi|eid)\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\btak\b/i],
  ["visual_style", /\b(?:style|theme|look|looks|feel|vibe|modern|minimal|elegant|premium|classy|colou?rful|clean)\b/i],
  ["approval", /\bfinal\s+(?:approval|say|call|decision)\b|\bapprove\s+kar/i],
];
const WEBSITE: Rule[] = [
  ["online_ordering", /\b(?:order(?:s|ing)?\s+online|online\s+(?:order|store|shop)\w*|buy\s+online|e-?commerce)\b/i],
  ["payment", /\b(?:pay|payments?|upi|cod|cash|razorpay|cashfree|paytm|cards?\s+payment|net\s*banking)\b/i],
  ["pages", /\bpages?\b|\b(?:home|about(?:\s+us)?|menu|gallery|contact|services)\s*,\s*\w+/i],
  ["domain_hosting", /\b(?:domain|hosting)\b/i],
  ["content_owner", /\b(?:photos?|pictures?|images|content|text)\b[^.]*\b(?:send|give|provide|share|dunga|dungi|denge|write|have)\b|\b(?:send|give|provide|share|write)\b[^.]*\b(?:photos?|pictures?|images|content|text)\b/i],
  ["delivery_area", /\bdeliver\w*\s+(?:to|in|within|only)\b/i],
  ["blog", /\bblogs?\b/i],
  ["analytics", /\banalytics\b/i],
];
const MOBILE_APP: Rule[] = [
  ["platforms", /\b(?:android|ios|iphone|play\s*store|app\s*store)\b/i],
  ["user_accounts", /\b(?:log\s?in|sign\s?up|register|otp|accounts?)\b/i],
  ["core_screens", /\bscreens?\b/i],
  ["admin_panel", /\badmin\b/i],
  ["notifications", /\bnotifications?\b/i],
  ["offline_mode", /\boffline\b/i],
  ["payment", /\b(?:pay|payments?|upi|cod|cash|razorpay)\b/i],
];
const LOGO: Rule[] = [
  ["logo_deliverables", /\b(?:icon|black\s+and\s+white|versions?|variations?)\b/i],
  ["file_formats", /\b(?:png|svg|jpe?g|pdf|ai\s+files?|formats?|vector)\b/i],
  ["colours", /\b(?:colou?rs?|red|blue|green|gold(?:en)?|black|white|pink|brown)\b/i],
  ["typography", /\b(?:fonts?|typography|lettering)\b/i],
  ["revision_rounds", /\b(?:revisions?|rounds?)\b/i],
];
const RULES: Record<ProjectType, Rule[]> = { website: [...WEBSITE, ...COMMON], mobile_app: [...MOBILE_APP, ...COMMON], logo: [...LOGO, ...COMMON] };

/**
 * "Customers should book appointments online", "with appointment booking", "patients appointment book kar sakein":
 * a feature of its own, never online ordering (the same filing as the full analysis). A noun or "book" alone isn't enough.
 */
const SLOT = String.raw`(?:appointments?|slots?|tables?|class(?:es)?|sessions?|consultations?|visits?|rooms?|seats?|stylists?|doctors?)`;
const BOOKING = new RegExp(
  String.raw`\b(?:online\s+(?:appointments?|bookings?|reservations?)|bookings?\s+(?:systems?|features?|options?|forms?|pages?)|book(?:ing)?\s+(?:(?:an?|the|their|my|your|our)\s+)?${SLOT}|${SLOT}\s+(?:book(?:ings?)?|reservations?)|book\s+(?:online|kar\w*)|reserve\s+(?:an?\s+)?${SLOT})\b`,
  "i",
);
const bookingLabel = (words: string) => (/\bappointments?\b/i.test(words) ? "Appointment booking" : /\btables?\b/i.test(words) ? "Table booking" : "Online booking");

/** "Gift cards later", "chat baad mein": the thing put off. Not "talk later" or "I'll call you later": a noun of up to three words. */
const NOT_A_THING = /\b(?:i|we|you|he|she|they|it|this|that|will|ll|can|let|talk|call|speak|see|send|share|tell|ping|catch|meet|discuss|decide|think|check|confirm|update|reply|do|maybe|main|hum|aap|baat|bata\w*|kar\w*|milte|dekh\w*|much|bit|little|days?|weeks?|months?|sooner|now|abhi|rest|baaki)\b/i;
function laterThing(clause: string): string | null {
  const thing = /^(.+?)\s+(?:can\s+(?:come|wait)\s+)?(?:later|baad\s+me(?:in)?)$/i.exec(clause)?.[1].replace(/^(?:and|the|an?|aur)\s+/i, "");
  if (!thing || thing.split(/\s+/).length > 3 || NOT_A_THING.test(thing) || !/^[\p{L}\p{M} -]+$/u.test(thing)) return null;
  return thing[0].toUpperCase() + thing.slice(1);
}

/** Words that say little on their own, wherever they are: they can only lower a status. */
const VAGUE = /\b(?:asap|soon|jaldi|urgent|modern|nice|good|simple|clean|premium|professional|elegant|classy|unique|calm|attractive)\b/gi;

const VAGUE_TIME = /^vague: "(?:asap|soon|jaldi|urgent)"$/i;
/** "A modern website ASAP" holds two vague words: the date is asked about "ASAP", the style about "modern". */
function ownVagueWords(decision: string | null | undefined, reasons: string[]): string[] {
  const kept = reasons.filter((r) => !r.startsWith("vague: ") || VAGUE_TIME.test(r) === (decision === "launch_date"));
  return kept.length > 0 ? kept : reasons;
}

function modalityOf(sentence: string, start: number, end: number): Modality {
  const s = detectSignals(sentence, expandToClause(sentence, start, end));
  return s.strongNegative ? "excluded" : s.weakNegative ? "weak_negative" : s.tentative ? "tentative" : s.conditional ? "conditional" : "required";
}

/** The brief from rules alone; null when they recognise nothing (then the plain error is more honest). */
export function quickCheck(text: string, now: Date = new Date(), you: string | null = null): AnalyzeResponse | null {
  const started = performance.now();
  const { sentences, chat } = splitRequest(text, you);
  const type = detectProjectType({}, sentences).type;
  const output: ModelOutput = { candidates: [], vagueTerms: [] };
  let project = false;
  for (const s of sentences) {
    if (isFreelancerLine(s)) continue;
    // "Both" after "pay online or at the clinic?": about what the question asked. The usual code reads the options out of it.
    const asked = isBareAnswer(s.text) ? precedingQuestion(s, sentences) : null;
    if (asked) {
      const quote = s.text.trim().replace(/[.!?]+$/, "");
      const about = RULES[type].filter(([, words]) => words.test(asked.text)).map(([decision]) => ({ decision, label: decisionName(decision) }));
      if (about.length === 0 && BOOKING.test(asked.text)) about.push({ decision: "other", label: bookingLabel(asked.text) });
      for (const { decision, label } of about) output.candidates.push({ label, decision, modality: "required", quote, sentenceId: s.id });
      continue;
    }
    const spans = clauseSpans(s.text).map((c) => ({ ...c, found: RULES[type].filter(([, words]) => words.test(s.text.slice(c.start, c.end))).map(([d]) => d) }));
    for (const [n, { start: clauseStart, end: clauseEnd, found }] of spans.entries()) {
      // "Home, Gallery, Contact pages": the names before the word belong to the list too.
      let start = clauseStart;
      if (found.includes("pages")) for (const before of spans.slice(0, n).reverse()) if (before.found.length === 0 && pageNames(s.text.slice(before.start, before.end)).length > 0) start = before.start; else break;
      // "Pages: home, services, gallery": the list runs on until something else is said.
      let end = clauseEnd;
      if (found.includes("pages")) for (const next of spans.slice(n + 1)) if (next.found.length === 0) end = next.end; else break;
      const quote = s.text.slice(start, end).trim().replace(/[.!?]+$/, "");
      if (!/[\p{L}\p{N}]/u.test(quote)) continue;
      const at = s.text.indexOf(quote, start);
      if (!project && found.length === 0 && namesProject(quote)) {
        project = true;
        output.candidates.push({ label: quote, decision: "project", modality: "required", quote, sentenceId: s.id });
      }
      const booking = BOOKING.exec(quote);
      if (booking) {
        // "A website for my clinic with appointment booking": the project, and the booking in it.
        const names = namesProject(quote);
        if (names && !project) {
          project = true;
          output.candidates.push({ label: quote, decision: "project", modality: "required", quote, sentenceId: s.id });
        }
        const words = names ? booking[0] : quote;
        const from = names ? at + booking.index : at;
        output.candidates.push({ label: bookingLabel(quote), decision: "other", modality: modalityOf(s.text, from, from + words.length), quote: words, sentenceId: s.id });
      }
      // "Abhi ke liye English only, Hindi later": each clause's language is a line of its own.
      const languages = siteLanguages(quote);
      if (languages.length > 0) {
        // "A website in Hindi and English": the languages, out of the project's own line.
        const words = namesProject(quote) ? new RegExp(`\\b${languages[0]}\\b(?:.*\\b${languages.at(-1)}\\b)?`, "i").exec(quote)![0] : quote;
        const from = at + quote.indexOf(words);
        output.candidates.push({ label: languages.join(" and "), decision: "other", modality: modalityOf(s.text, from, from + words.length), quote: words, sentenceId: s.id });
      }
      // "Gift cards later": whatever it is, kept as something for later.
      const put = found.length === 0 && !booking && languages.length === 0 ? laterThing(quote) : null;
      if (put) output.candidates.push({ label: put, decision: "other", modality: "tentative", quote, sentenceId: s.id });
      for (const decision of found) output.candidates.push({ label: decisionName(decision), decision, modality: modalityOf(s.text, at, at + quote.length), quote, sentenceId: s.id });
    }
    for (const m of s.text.matchAll(VAGUE)) output.vagueTerms.push({ term: m[0], sentenceId: s.id });
  }
  if (output.candidates.length === 0) return null;
  const assessed = assessItems(text, sentences, output, now);
  const items = assessed.items
    .map((i) => ({ ...i, reasons: ownVagueWords(i.decision, i.reasons) }))
    .map((i) => (i.status === "Confirmed" ? { ...i, status: "Unclear" as const, reasons: [...i.reasons, "not reviewed"] } : i));
  return {
    sentences,
    ...(chat && { chat }),
    ...finishBrief({ ...assessed, items }, sentences),
    meta: { model: "none (keyword and date rules)", ms: Math.round(performance.now() - started), reviewMs: null, reviewStatus: "failed", quick: true },
  };
}
