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
  summarise,
  type MatchQuestion,
  type Passage,
  type MatchResult,
  type MatchStatus,
  type ProposalDraft,
  type ReplyKind,
  type UnverifiedMatch,
} from "./reply";
import type { Decision, Modality } from "./schema";
import type { Sentence } from "./sentences";
import {
  DISTINCT_FEATURE_REASON,
  distinctFeature,
  evaluate,
  fulfilmentModes,
  PROJECT_VAGUE_DECISIONS,
  type Evaluated,
  shiftSpans,
} from "./status";
import { isOptionWord, styleChoice, type StyleChoice } from "./style";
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
): Pick<MatchResult, "proposals" | "unverified" | "unanswered" | "none"> {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const proposals: ProposalDraft[] = [];
  const none = new Set<string>();
  const unverified: UnverifiedMatch[] = [];
  const seen = new Set<string>();

  for (const m of output.matches) {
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
    const question = feature ? newTarget(questions) : asked;
    // Context or small talk: verified, never a proposal, and not listed as unmatched.
    if (m.kind === "none") {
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
    const checked = assignParts(question.decision, checkPassages(reply, sentence, c, question.decision, m.modality, vague, referenceDate));
    // "In about 10 days": code counted the day, so it is Partial (a day to lock in), never Ambiguous, whatever the model said.
    const approximateDay = checked.some((x) => x.reasons.some(isApproximateDateReason)) && checked.every((x) => x.status !== "Ambiguous");
    const modelStatus = approximateDay && STATUS[m.status] === "Ambiguous" ? "Partial" : STATUS[m.status];
    const passages = styleDelegation(applyModelStatus(checked, modelStatus), style);
    const whole = summarise(passages);
    const multiple = passages.length > 1 || passages.some((x) => x.part);

    if (feature) for (const x of passages) x.reasons = [...x.reasons, `${DISTINCT_FEATURE_REASON}: ${feature}`];
    proposals.push({
      questionId: question.id,
      decision: question.decision,
      question: question.text,
      // Never the question: an empty label is filled in by addMatchResult from the brief.
      // "2" alone names the option it stands for.
      label: style?.kind === "option" && style.byNumber ? style.option : m.label.trim(),
      answer: style?.kind === "option" && style.byNumber ? style.option : m.answer.trim(),
      modality: m.modality,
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
