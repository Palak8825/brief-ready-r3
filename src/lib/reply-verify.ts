import {
  clauseSpans,
  DELEGATED_REASON,
  detectSignals,
  expandToClause,
  isApproximateDateReason,
  isDelegatedReason,
  isModifierClause,
  isTimingPhrase,
  isUnknownReason,
  type ClauseMatch,
  type ClauseSignals,
} from "./clause";
import {
  assignParts,
  combinedStatus,
  groupByQuestion,
  markConditions,
  joinElaborations,
  markLater,
  mergeConditionalGroups,
  markReopens,
  markMissingParts,
  MATCH_STATUS_RANK,
  NEW_TARGET,
  OWNED,
  PART_WORDS,
  summarise,
  type MatchQuestion,
  type Passage,
  type MatchResult,
  type MatchStatus,
  type ProposalDraft,
  type ReplyKind,
  type UnverifiedMatch,
} from "./reply";
import { ruledOutLabel } from "./copy";
import type { Decision, Modality } from "./schema";
import type { Sentence } from "./sentences";
import {
  BUDGET_AMOUNT_MISSING,
  DISTINCT_FEATURE_REASON,
  distinctFeature,
  evaluate,
  fulfilmentModes,
  parseConcreteDate,
  PAYMENT_METHOD_MISSING,
  PROJECT_VAGUE_DECISIONS,
  type Evaluated,
  shiftSpans,
} from "./status";
import { isOptionWord, styleChoice, type StyleChoice } from "./style";
import { onlyContactDetails } from "./contact-mask";
import { datedPart, partDateReason } from "./topics";
import { verifyQuote } from "./verifyQuote";

/**
 * Reply verification: pure code, safe in the browser. Every match (the
 * model's, or one built by code from a confirmation-link reply) is checked
 * here: its quote against the exact reply, then the same Evidence Lock checks
 * as the original request. Code can only downgrade the status it is given.
 */

/** A match to verify: the model's output shape (reply-match.ts validates it with zod). */
export interface MatchOutput {
  matches: {
    questionId: string;
    sentenceId: string;
    quote: string;
    answer: string;
    label: string;
    modality: Modality;
    status: "clear" | "partial" | "ambiguous";
    contradicts: boolean;
    vagueTerms: string[];
    kind?: ReplyKind;
  }[];
}

const STATUS: Record<MatchOutput["matches"][number]["status"], MatchStatus> = {
  clear: "Clear",
  partial: "Partial",
  ambiguous: "Ambiguous",
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const containsWord = (text: string, term: string) => {
  const t = term.trim();
  if (!t) return false;
  const pre = /^\w/.test(t) ? "\\b" : "";
  const post = /\w$/.test(t) ? "\\b" : "";
  return new RegExp(`${pre}${escapeRe(t)}${post}`, "i").test(text);
};

/** "It's nice.", "Those are good.", "That looks great": a judgement of the existing work, nothing more. */
const PRAISE =
  /^(?:it|this|that|they|those|these)(?:['’]s|\s+is|\s+are|\s+was|\s+were|\s+looks?|\s+feels?|\s+seems?)\s+(?:really\s+|very\s+|quite\s+|so\s+)?(?:nice|good|great|fine|lovely|ok(?:ay)?)\W*$/i;

/** The same vague words the request check spawns items for, plus what the model listed (if really in the quote). */
const CODE_VAGUE_WORDS = Object.keys(PROJECT_VAGUE_DECISIONS);

/** What the wording checks allow: code can only lower the model's status. */
export function codeStatus(evaluated: Evaluated): MatchStatus {
  if (evaluated.status !== "Unclear") return "Clear";
  const ambiguous =
    Boolean(evaluated.coveredVague?.length) ||
    evaluated.reasons.some((r) => r.startsWith("vague: ") || r === "negation in clause");
  return ambiguous ? "Ambiguous" : "Partial";
}

const lower = (a: MatchStatus, b: MatchStatus): MatchStatus => (MATCH_STATUS_RANK[a] >= MATCH_STATUS_RANK[b] ? a : b);

/** The wording that backs each of the model's modalities. */
const MODALITY_SIGNAL: Partial<Record<Modality, "strongNegative" | "weakNegative" | "tentative" | "conditional">> = {
  excluded: "strongNegative",
  weak_negative: "weakNegative",
  tentative: "tentative",
  conditional: "conditional",
};

/**
 * The clauses a quote covers, each with the clauses that only modify it
 * ("I guess", "If budget allows") folded in. At least one.
 */
function passageRanges(sentence: string, whole: ClauseMatch): ClauseMatch[] {
  if (whole.first === -1) return [whole];
  const spans = clauseSpans(sentence);
  const idx = Array.from({ length: whole.last - whole.first + 1 }, (_, k) => whole.first + k);
  const content = idx.filter((i) => !isModifierClause(sentence.slice(spans[i].start, spans[i].end)));
  if (content.length <= 1) return [whole];
  // Each modifier joins the content clause before it (or the first one, when it leads).
  const owner = (i: number) => content.filter((c) => c <= i).at(-1) ?? content[0];
  return content.map((c) => {
    const mine = idx.filter((i) => owner(i) === c);
    const first = Math.min(...mine);
    const last = Math.max(...mine);
    return { start: spans[first].start, end: spans[last].end, first, last };
  });
}

/**
 * The Evidence Lock clause by clause ("We already bought sweetcrumbs.in" |
 * "I don't know anything about hosting"): a negation or hedge in one clause
 * never colours another. The model's modality covers the whole quote, so when
 * its wording is in some clauses only, the other clauses are read as stated.
 */
function checkPassages(
  reply: string,
  sentence: Sentence,
  quote: { start: number; end: number },
  decision: Decision,
  modality: Modality,
  vagueTerms: readonly string[],
  referenceDate: Date,
): Passage[] {
  const qs = quote.start - sentence.start;
  const qe = quote.end - sentence.start;
  const ranges = passageRanges(sentence.text, expandToClause(sentence.text, qs, qe));
  const signals: ClauseSignals[] = ranges.map((r) => detectSignals(sentence.text, r));
  const key = MODALITY_SIGNAL[modality];
  const somewhere = key !== undefined && signals.some((s) => s[key]);
  return ranges.map((r, i) => {
    const offsets = { start: sentence.start + Math.max(qs, r.start), end: sentence.start + Math.min(qe, r.end) };
    const clauseOffsets = { start: sentence.start + r.start, end: sentence.start + r.end };
    const clause = reply.slice(clauseOffsets.start, clauseOffsets.end);
    const text = reply.slice(offsets.start, offsets.end);
    const own = somewhere && key && !signals[i][key] ? "required" : modality;
    // "It's nice" judges what the client has seen: praise, not a vague requirement word.
    const vague = PRAISE.test(clause) ? [] : vagueTerms.filter((t) => containsWord(text, t));
    const { hedges, ...evaluated } = evaluate(decision, own, signals[i], clause, vague, referenceDate);
    const modes = decision === "online_ordering" ? fulfilmentModes(clause) : [];
    return {
      sentenceId: sentence.id,
      quote: text,
      clause,
      offsets,
      clauseOffsets,
      status: codeStatus(evaluated),
      itemStatus: evaluated.status === "Superseded" ? "Unclear" : evaluated.status,
      reasons: evaluated.reasons,
      ...(hedges && { hedgeOffsets: shiftSpans(hedges, sentence.start) }),
      ...(evaluated.parsedDate && { parsedDate: evaluated.parsedDate }),
      ...(evaluated.launch && { launch: evaluated.launch }),
      ...(modes.length > 0 && { fulfilment: modes }),
    };
  });
}

/** Open only because these words don't hold the answer ("Sorry", "we have a family wedding"). */
const NO_ANSWER = new Set(["no concrete date", PAYMENT_METHOD_MISSING, BUDGET_AMOUNT_MISSING]);
const withoutAnswer = (x: Passage) => {
  const open = x.reasons.filter((r) => !r.startsWith("stated as "));
  return open.length > 0 && open.every((r) => NO_ANSWER.has(r));
};

/** "Move it from 25 January to 1 February", "25 January won't work": the date they are leaving. Blanked, so offsets stay. */
const DAY = String.raw`(?:\d{1,2}(?:st|nd|rd|th)?(?:\s+of)?\s+[a-z]{3,9}\b|[a-z]{3,9}\s+\d{1,2}(?:st|nd|rd|th)?\b|\d{1,2}(?:st|nd|rd|th)?\b)(?:,?\s+20\d\d\b)?`;
const LEAVING = String.raw`(?:from|instead\s+of|rather\s+than|not(?:\s+(?:on|by))?|(?:can|won|don)['’]?t\s+(?:do|make|manage|want|keep)|cannot\s+(?:do|make|manage|keep))`;
const TOO_SOON = String.raw`(?:(?:won|doesn|can)['’]?t\s+work|(?:is\s+not|isn['’]?t|not)\s+possible|is\s+(?:too\s+(?:early|soon)|not\s+ok(?:ay)?))`;
const OLD_DATE = new RegExp(`\\b${LEAVING}\\s+(?:the\\s+)?${DAY}|\\b${DAY}\\s+${TOO_SOON}\\b`, "gi");
export function withoutOldDate(note: string, hasDate: (text: string) => boolean): string {
  const rest = note.replace(OLD_DATE, (m) => " ".repeat(m.length));
  return rest !== note && hasDate(rest) ? rest : note;
}

/**
 * A sign-off link note is one answer to one item, so it is one quote: "Sorry,
 * make it 1 February, we have a family wedding". Its clauses are still checked
 * one by one, but one that only surrounds the answer never lowers it. A real
 * doubt ("not sure yet"), a condition and an exclusion beside something wanted
 * still count, as in any reply.
 */
function wholeNote(passages: Passage[], reply: string, sentence: Sentence, decision: Decision): Passage[] {
  const answers = passages.filter((x) => !withoutAnswer(x));
  const dated = decision === "launch_date" ? passages.filter((x) => x.status === "Clear" && x.itemStatus === "Confirmed" && (x.launch || x.parsedDate)) : [];
  // "We can't do 25 January, make it 1 February": what they turn down is the old date, not the new one.
  const doubts = answers.filter((x) => !dated.includes(x) && x.itemStatus === "Unclear" && !x.reasons.includes("negation in clause"));
  const kept = dated.length ? passages.filter((x) => dated.includes(x) || doubts.includes(x)) : answers.length ? answers : passages.slice(0, 1);
  // "Cash only, no UPI": one part wanted, one ruled out. Both must stay in the brief.
  const ruledOut = kept.filter((x) => x.itemStatus === "OutOfScope").length;
  if (ruledOut > 0 && ruledOut < kept.length) return kept;
  const span = { start: sentence.start, end: sentence.end };
  const { hedgeOffsets, parsedDate, launch, fulfilment, ...sum } = summarise(kept);
  return [{ sentenceId: sentence.id, quote: reply.slice(span.start, span.end), clause: reply.slice(span.start, span.end), offsets: span, clauseOffsets: span, ...sum, ...(hedgeOffsets && { hedgeOffsets }), ...(parsedDate && { parsedDate }), ...(launch && { launch }), ...(fulfilment && { fulfilment }) }];
}

/**
 * "4" ("Not sure: I'll suggest…") on the style question leaves the choice to
 * you, like "you decide": Partial, with the delegation as its reason. Wording
 * the clause checks already caught is left as it is.
 */
function styleDelegation(passages: Passage[], style: StyleChoice | null): Passage[] {
  if (style?.kind !== "delegated") return passages;
  if (passages.some((x) => x.reasons.some((r) => isDelegatedReason(r) || isUnknownReason(r)))) return passages;
  return passages.map((x) => ({
    ...x,
    status: lower(x.status, "Partial"),
    itemStatus: "Unclear",
    reasons: [...x.reasons, `${DELEGATED_REASON}: "${style.words}"`],
  }));
}

/**
 * Passages after the model's status: code can only lower it. When code finds
 * the whole answer clearer than the model does, it can't tell which clause the
 * model doubted, so every passage takes the model's status.
 */
export function applyModelStatus(passages: readonly Passage[], modelStatus: MatchStatus): Passage[] {
  if (MATCH_STATUS_RANK[modelStatus] <= MATCH_STATUS_RANK[combinedStatus(passages)]) return [...passages];
  return passages.map((x) => ({ ...x, status: lower(x.status, modelStatus) }));
}

/** "We bought the domain", "domain is sweetcrumbs.in", "host it on Vercel": this part has its answer. */
const PART_SETTLED = new RegExp(
  [
    OWNED.source,
    String.raw`\b(?:we|i|we['’]ve|i['’]ve)\s+(?:have\s+)?(?:bought|purchased|registered|booked|own|have|got)\b`,
    String.raw`\bdomain(?:\s+name)?\s*(?:is|:|will\s+be)\s*[a-z0-9-]+\.[a-z]{2,}`,
    String.raw`\b(?:domain|hosting)\b.*\b(?:le\s+li(?:ya|ye)|khar[ie]+d\s+li(?:ya|ye))\b`,
    String.raw`\bhost(?:ing|ed)?\s+(?:it\s+)?(?:on|with|at)\s+\S+`,
  ].join("|"),
  "i",
);
/** "We don't need hosting": ruled out. "We don't have a domain" is not. */
const NOT_NEEDED = /\b(?:don['’]?t|do\s+not|no)\s+(?:need|want)\b|\bnot\s+needed\b|\bnahi\s+chahiye\b/i;
const NEGATED = /\b(?:no|not|never|without|nahi|nahin)\b|n['’]t\b/i;
/** A clause code reads as about the domain or hosting even when the AI skipped it: an address alone ("hi@shop.in", "like nike.com") isn't enough. */
const NAMES_PART = /\b(?:domains?|host(?:ing|ed)?|web\s*address)\b/i;
const OWNS_ADDRESS = (clause: string) => OWNED.test(clause) && !/@/.test(clause) && PART_WORDS.domain.test(clause);

/**
 * Domain and hosting: which clauses are about them is decided here, not by the
 * AI. A clause naming either that the AI skipped (or filed as something new)
 * is added to the domain question, so the same reply always splits the same way.
 */
function withDomainClauses(matches: MatchOutput["matches"], sentences: readonly Sentence[], questions: readonly MatchQuestion[]): MatchOutput["matches"] {
  const question = questions.find((q) => q.decision === "domain_hosting" && !q.dormant && !q.isNew);
  if (!question) return matches;
  const isNew = new Set(questions.filter((q) => q.isNew).map((q) => q.id));
  const plain = (t: string) => t.replace(/\s+/g, " ").replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  const out = [...matches];
  for (const s of sentences) {
    for (const span of clauseSpans(s.text)) {
      const clause = s.text.slice(span.start, span.end).trim();
      // A question back to you ("Do we need hosting?") is not an answer.
      if (!(NAMES_PART.test(clause) || OWNS_ADDRESS(clause)) || /\?\s*$/.test(clause)) continue;
      const covers = (m: MatchOutput["matches"][number]) => m.sentenceId === s.id && (plain(m.quote).includes(plain(clause).replace(/[.,;!]+$/, "")) || plain(clause).includes(plain(m.quote)));
      if (out.some((m) => m.questionId === question.id && m.kind !== "none" && covers(m))) continue;
      const filedAsNew = out.findIndex((m) => isNew.has(m.questionId) && covers(m) && plain(clause).includes(plain(m.quote)));
      const quote = clause.replace(/[.,;!\s]+$/, "");
      const match = { questionId: question.id, sentenceId: s.id, quote, answer: quote, label: "Domain and hosting", modality: "required" as const, status: "clear" as const, contradicts: false, vagueTerms: [] };
      if (filedAsNew >= 0) out[filedAsNew] = { ...match, quote: out[filedAsNew].quote };
      else out.push(match);
    }
  }
  return out;
}

/** Domain and hosting passages keep the status their words give: the AI's own reading only counts where the words settle nothing. */
function applyPartStatus(passages: readonly Passage[], modelStatus: MatchStatus): Passage[] {
  const settled = (x: Passage) => x.part && x.status === "Clear" && PART_SETTLED.test(x.clause) && !NEGATED.test(x.clause);
  if (!passages.some((x) => x.part)) return applyModelStatus(passages, modelStatus);
  // "We already have a domain, smithlaw.in": the second clause belongs to the part the first one settles.
  const parts = new Set(passages.filter(settled).map((x) => x.part));
  return passages.map((x) => (parts.has(x.part) || x.status !== "Clear" ? x : { ...x, status: lower(x.status, modelStatus === "Clear" ? "Clear" : "Partial") }));
}

/**
 * Deterministic: keeps a match only if its question was sent and its quote is
 * an exact substring of the cited reply sentence (same normalisation as the
 * request: whitespace and curly quotes only). Nothing is repaired.
 */
export function verifyMatches(
  reply: string,
  sentences: readonly Sentence[],
  output: MatchOutput,
  questions: readonly MatchQuestion[],
  referenceDate: Date,
  /** Sign-off link notes: each sentence is one whole answer. */
  { wholeNotes = false }: { wholeNotes?: boolean } = {},
): Pick<MatchResult, "proposals" | "unverified" | "unanswered" | "none"> {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const proposals: ProposalDraft[] = [];
  const none = new Set<string>();
  const unverified: UnverifiedMatch[] = [];
  const seen = new Set<string>();

  for (const m of withDomainClauses(output.matches, sentences, questions)) {
    const asked = byId.get(m.questionId);
    if (!asked) {
      unverified.push({ questionId: m.questionId, question: null, sentenceId: m.sentenceId, quote: m.quote, reason: "unknown_question" });
      continue;
    }
    const check = verifyQuote(
      { label: m.label, decision: asked.decision, modality: m.modality, sentenceId: m.sentenceId, quote: m.quote },
      sentences,
      reply,
    );
    if (!check.ok) {
      unverified.push({ questionId: m.questionId, question: asked.text, sentenceId: m.sentenceId, quote: m.quote, reason: check.candidate.reason });
      continue;
    }
    const c = check.candidate;
    // Reservations or registration matched to online ordering are a feature of their own (D5).
    const feature = asked.decision === "online_ordering" ? distinctFeature(c.matchedText) : null;
    // "Sale page 20 March tak" answers for that page, never for the launch: its own question, or something new.
    const part = asked.decision === "launch_date" && !wholeNotes ? partInReply(c.matchedText, sentences.find((x) => x.id === c.sentenceId)?.text ?? "") : null;
    const partAsked = questions.find((q) => q.decision === "other" && !q.isNew && !q.settled && q.id !== asked.id && !!part && q.text.toLowerCase().includes(part.toLowerCase()));
    const question = feature ? newTarget(questions) : part ? (partAsked ?? newTarget(questions)) : asked;
    // A question about one part's date is read as a date, whatever the model matched.
    const dated = part ?? (asked.decision === "other" && !asked.isNew ? datedPart(/^You said “(.+)”\. Which exact date/.exec(asked.text)?.[1] ?? "") : null);
    const readAs = dated ? "launch_date" : question.decision;
    // Context or small talk: verified, never a proposal, and not listed as unmatched.
    // The same for "mail me at riya@example.com" filed as something new: the client's own contact.
    if (m.kind === "none" || (question.decision === "other" && onlyContactDetails(c.matchedText))) {
      none.add(c.sentenceId);
      continue;
    }
    const key = `${question.id}|${c.start}|${c.end}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const sentence = sentences.find((s) => s.id === c.sentenceId)!;
    const match = expandToClause(sentence.text, c.start - sentence.start, c.end - sentence.start);
    const clauseOffsets = { start: sentence.start + match.start, end: sentence.start + match.end };
    const clause = reply.slice(clauseOffsets.start, clauseOffsets.end);
    // An answer to the style question: "2", "Clean and minimal", or "you decide".
    const style = question.decision === "visual_style" ? styleChoice(c.matchedText) : null;
    const vague = [
      ...new Set([
        // "for now" is timing, never a vague term.
        ...m.vagueTerms.filter((t) => containsWord(c.matchedText, t) && !isTimingPhrase(t)).map((t) => t.trim()),
        ...CODE_VAGUE_WORDS.filter((w) => containsWord(c.matchedText, w)),
      ].map((t) => t.toLowerCase())),
    ].filter((t) => style?.kind !== "option" || !isOptionWord(t)); // picking "Clean and minimal" is a choice, not a vague word
    // Domain and hosting are read by their words alone: the AI's own flag never colours one part with the other.
    const inParts = question.decision === "domain_hosting";
    const hasDate = (t: string) => parseConcreteDate(t, referenceDate) !== null;
    const noteText = wholeNotes && question.decision === "launch_date" ? withoutOldDate(sentence.text, hasDate) : sentence.text;
    const read = noteText === sentence.text ? { reply, sentence } : { reply: reply.slice(0, sentence.start) + noteText + reply.slice(sentence.end), sentence: { ...sentence, text: noteText } };
    // "25 January won't work, 1 February please": the "won't" went with the old date.
    const noteModality = noteText !== sentence.text && (m.modality === "excluded" || m.modality === "weak_negative") ? "required" : m.modality;
    const clauses = checkPassages(read.reply, read.sentence, c, readAs, inParts ? (NOT_NEEDED.test(c.matchedText) ? "excluded" : "required") : noteModality, inParts ? vague.filter((t) => CODE_VAGUE_WORDS.includes(t)) : vague, referenceDate);
    if (dated) for (const x of clauses) delete x.launch;
    const checked = assignParts(question.decision, wholeNotes && !inParts ? wholeNote(clauses, reply, sentence, question.decision) : clauses);
    // "In about 10 days": code counted the day, so it is Partial (a day to lock in), never Ambiguous, whatever the model said.
    const approximateDay = checked.some((x) => x.reasons.some(isApproximateDateReason)) && checked.every((x) => x.status !== "Ambiguous");
    const modelStatus = approximateDay && STATUS[m.status] === "Ambiguous" ? "Partial" : STATUS[m.status];
    const passages = styleDelegation(inParts ? applyPartStatus(checked, modelStatus) : applyModelStatus(checked, modelStatus), style);
    if (dated) for (const x of passages) x.reasons = [...x.reasons, partDateReason(dated.toLowerCase())];
    const whole = summarise(passages);
    const multiple = passages.length > 1 || passages.some((x) => x.part);

    if (feature) for (const x of passages) x.reasons = [...x.reasons, `${DISTINCT_FEATURE_REASON}: ${feature}`];
    proposals.push({
      questionId: question.id,
      decision: question.decision,
      question: question.text,
      // Never the question: an empty label is filled in by addMatchResult from the brief.
      // "2" alone names the option it stands for.
      label: dated ? `${dated} date` : style?.kind === "option" && style.byNumber ? style.option : whole.itemStatus === "OutOfScope" ? ruledOutLabel(m.label.trim()) : m.label.trim(),
      answer: style?.kind === "option" && style.byNumber ? style.option : m.answer.trim(),
      // "We can't do 25 January, make it 1 February" asks for a date: the "can't" isn't about it.
      modality: wholeNotes && whole.itemStatus === "Confirmed" ? "required" : m.modality,
      ...whole,
      ...(feature && { reasons: [...whole.reasons, `${DISTINCT_FEATURE_REASON}: ${feature}`] }),
      modelStatus,
      sentenceId: c.sentenceId,
      quote: c.matchedText,
      clause,
      offsets: { start: c.start, end: c.end },
      clauseOffsets,
      aiContradiction: m.contradicts,
      ...(m.kind && m.kind !== "answers" && { kind: m.kind }),
      ...(question.settled && { settled: true }),
      ...(multiple && { passages }),
    });
  }

  // Several passages answering one question make one proposal (R10 + R11), never two competing ones.
  const grouped = joinElaborations(mergeConditionalGroups(groupByQuestion(proposals)).map(markLater).map(markReopens)).map(markMissingParts).map(markConditions);
  proposals.splice(0, proposals.length, ...grouped);
  const answered = new Set(proposals.map((p) => p.questionId));
  // Settled, dormant and NEW entries are not questions: they are never "unanswered".
  const unanswered = questions.filter((q) => !q.settled && !q.dormant && !q.isNew && !answered.has(q.id)).map((q) => q.id);
  // A sentence some proposal quotes is not context, whatever else the model said about it.
  const quoted = new Set(proposals.flatMap((p) => (p.passages ?? [p]).map((x) => x.sentenceId)));
  return { proposals, unverified, unanswered, none: [...none].filter((id) => !quoted.has(id)) };
}

/** The part a date in a reply is for, from the matched words or the sentence around them ("20 March" out of "Sale page 20 March tak"). */
function partInReply(quote: string, sentence: string): string | null {
  const at = sentence.indexOf(quote);
  const clause = at === -1 ? null : expandToClause(sentence, at, at + quote.length);
  return datedPart(quote) ?? (clause ? datedPart(sentence.slice(clause.start, clause.end)) : null);
}

/** The NEW entry as sent, or one like it when the caller sent none. */
function newTarget(questions: readonly MatchQuestion[]): MatchQuestion {
  return (
    questions.find((q) => q.isNew) ?? {
      id: NEW_TARGET,
      decision: "other",
      text: "Something new the brief doesn't cover yet",
      state: "Missing",
      evidence: [],
      isNew: true,
    }
  );
}
