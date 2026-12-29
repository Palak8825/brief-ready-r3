import { joinSplitItems } from "./one-item";
import { settleContent } from "./content-parts";
import { normaliseMessage } from "./conversation";
import { ruledOutLabel } from "./copy";
import { buildChecklist, type ChecklistRow, type Ratio } from "./checklist";
import { asksYou, betweenYou, DELEGATION } from "./clause";
import { buildQuestions, type Question } from "./questions";
import { projectDecision } from "./project-decisions";
import { suggestedValue } from "./suggestions";
import type { ModelOutput, VagueTerm } from "./schema";
import { lowerAimedAtAi, withMissed } from "./missed";
import { onlyContactDetails } from "./contact-mask";
import { isFiller } from "./filler";
import { isFreelancerLine, type Sentence } from "./sentences";
import { isBareAnswer, precedingQuestion } from "./speakers";
import { assignStatuses, type BriefItem, type BriefNote, type ProjectOverview, type StatusResult } from "./status";
import { normalise, verifyCandidates } from "./verifyQuote";
import { detectBusiness, detectProjectType, STYLE_VAGUE, suggestionsFor, TYPE_VAGUE, type BusinessInfo, type ProjectType, type ProjectTypeInfo, type Suggestion } from "./project-type";

/** Everything code decides from one model output. Pure: no model calls. */
export interface Brief {
  project: ProjectOverview[];
  items: BriefItem[];
  checklist: ChecklistRow[];
  coverage: Ratio;
  resolution: Ratio;
  vagueTerms: VagueTerm[];
  /** Sentences that produced no verified item and no vague term. */
  notUsed: NotUsedSentence[];
  /** Ranked High → Low. */
  questions: Question[];
  /** Context the client gave that is no deliverable ("Total page count approximate ('around 5')"). Absent when empty. */
  notes?: BriefNote[];
  /** What is being made and how that was decided. Absent in briefs saved before Round 3: a website. */
  projectType?: ProjectTypeInfo;
  /** Websites: the kind of business (BUSINESS_TYPES), detected from the client's words. */
  business?: BusinessInfo;
  /** Commonly missed decisions for that business: suggestions, never the client's words. */
  suggestions?: Suggestion[];
}

export interface NotUsedSentence {
  sentenceId: string;
  text: string;
  note: string;
  /** "Share some sample designs": asked of you, not of the site. Listed under "Client asked you to". */
  askedYou?: boolean;
}

export const NOT_USED_NOTE = "No requirement was extracted from this sentence — check it manually";
export const CONTACT_NOTE = "How to reach the client; it is not a requirement for the site";
export const ASKED_YOU_NOTE = "The client asked you to do this; it is not a requirement for the site";

/**
 * Nothing from the request may silently disappear, except conversational
 * filler ("Hi!", "Thanks so much"), which carries no requirement. In a chat,
 * the freelancer's own lines are context, never listed; nor is a bare answer
 * ("Both.") to their question when the rest of that message was used.
 */
export function findNotUsed(
  sentences: readonly Sentence[],
  usedSentenceIds: ReadonlySet<string>,
): NotUsedSentence[] {
  const answerCovered = (s: Sentence) =>
    isBareAnswer(s.text) &&
    precedingQuestion(s, sentences) !== null &&
    sentences.some((o) => o.message === s.message && o.id !== s.id && usedSentenceIds.has(o.id));
  return sentences
    .filter((s) => !usedSentenceIds.has(s.id) && !isFiller(s.text) && !isFreelancerLine(s) && !answerCovered(s))
    .map((s) => (onlyContactDetails(s.text) ? { sentenceId: s.id, text: s.text, note: CONTACT_NOTE } : asksYou(s.text) ? { sentenceId: s.id, text: s.text, note: ASKED_YOU_NOTE, askedYou: true } : { sentenceId: s.id, text: s.text, note: NOT_USED_NOTE }));
}

/** Keep only vague terms that really occur (case-insensitively) in the cited sentence, never in the freelancer's lines. */
export function verifyVagueTerms(terms: readonly VagueTerm[], sentences: readonly Sentence[]): VagueTerm[] {
  return terms.filter((t) => {
    const sentence = sentences.find((s) => s.id === t.sentenceId);
    if (!sentence || isFreelancerLine(sentence)) return false;
    const term = normalise(t.term).text.trim().toLowerCase();
    // "u decide": the choice left to you, which the wording checks record. Not a word to ask the client about.
    const text = normalise(sentence.text).text.toLowerCase();
    const handed = [...text.matchAll(new RegExp(DELEGATION.source, "gi"))].some((m) => m[0].includes(term) || !/\p{L}/u.test(term.replace(m[0], "")));
    return term.length > 0 && !handed && text.includes(term);
  });
}

/** Step 1: verify quotes and assign statuses. The AI review runs between this and finishBrief. */
export interface Assessed extends StatusResult {
  vagueTerms: VagueTerm[];
  usedSentenceIds: Set<string>;
  projectType: ProjectTypeInfo;
  business: BusinessInfo | null;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A mobile app's or a logo's own vague words ("minimal", "premium",
 * "user-friendly"), added by code where the client wrote them. Like every
 * vague word, they can only lower a status. Websites: none added.
 */
export function typeVagueTerms(type: ProjectType, sentences: readonly Sentence[], known: readonly VagueTerm[]): VagueTerm[] {
  const extra: VagueTerm[] = [];
  for (const s of sentences) {
    if (isFreelancerLine(s)) continue;
    for (const word of TYPE_VAGUE[type]) {
      const m = new RegExp(`\\b${escapeRe(word)}\\b`, "i").exec(s.text);
      if (!m) continue;
      const term = m[0];
      const seen = [...known, ...extra].some((t) => t.sentenceId === s.id && t.term.toLowerCase().includes(term.toLowerCase()));
      if (!seen) extra.push({ term, sentenceId: s.id });
    }
  }
  return extra;
}

/** "Something calm looking", with "calm" not flagged by the model: the words in its style quotes that code knows are vague. */
function styleVagueTerms(verified: readonly { decision: string; matchedText: string; sentenceId: string }[], known: readonly VagueTerm[]): VagueTerm[] {
  const words = verified.filter((c) => c.decision === "visual_style").flatMap((c) => [...c.matchedText.matchAll(STYLE_VAGUE)].map((m) => ({ term: m[0], sentenceId: c.sentenceId })));
  return words.filter((w, i) => ![...known, ...words.slice(0, i)].some((t) => t.sentenceId === w.sentenceId && t.term.toLowerCase().includes(w.term.toLowerCase())));
}

export function assessItems(
  request: string,
  sentences: readonly Sentence[],
  output: ModelOutput,
  referenceDate: Date,
): Assessed {
  const candidates = withMissed(output, sentences)
    .map((c) => projectDecision(c, sentences))
    // "Mail rao.clinic@gmail.com": the client's own contact, not a requirement.
    .filter((c) => c.decision === "project" || !onlyContactDetails(c.quote))
    .filter((c) => !((c.decision === "other" || c.decision === "order_handling") && betweenYou(c.quote)));
  const { verified, rejected } = verifyCandidates(candidates, sentences, request);
  const projectType = detectProjectType(output, sentences);
  const business = detectBusiness(output, sentences, projectType.type);
  const modelTerms = verifyVagueTerms(output.vagueTerms, sentences);
  const typeTerms = [...modelTerms, ...typeVagueTerms(projectType.type, sentences, modelTerms)];
  const vagueTerms = [...typeTerms, ...styleVagueTerms(verified, typeTerms)];
  const { project, items: read, notes } = assignStatuses({ request, sentences, verified, rejected, vagueTerms, referenceDate, projectType: projectType.type });
  const usedSentenceIds = new Set([...verified, ...vagueTerms].map((x) => x.sentenceId));
  return { project, items: mergeRepeats(lowerAimedAtAi(read, sentences)), notes, vagueTerms, usedSentenceIds, projectType, business };
}

/** Step 2: checklist, not-used sentences and questions from the (possibly reviewed) items. */
export function finishBrief(assessed: Assessed, sentences: readonly Sentence[]): Brief {
  const { project, vagueTerms, notes, projectType, business } = assessed;
  // After the review, which reads each quote on its own: a page it doubted stays apart.
  const items = joinSplitItems(settleContent(assessed.items), sentences).map((i) => (i.status === "OutOfScope" ? { ...i, label: ruledOutLabel(i.label) } : i));
  const { rows, coverage, resolution } = buildChecklist(items, projectType.type);
  const notUsed = findNotUsed(sentences, assessed.usedSentenceIds);
  const questions = buildQuestions(items, rows, sentences, projectType.type, (d) => suggestedValue({ sentences, checklist: rows, projectType, ...(business && { business }) }, d));
  const suggestions = suggestionsFor(projectType.type, business);
  return {
    project,
    items,
    checklist: rows,
    coverage,
    resolution,
    vagueTerms,
    notUsed,
    questions,
    ...(notes?.length ? { notes } : {}),
    projectType,
    ...(business && { business }),
    ...(suggestions.length && { suggestions }),
  };
}

/** Both steps, without a review. */
export function buildBrief(
  request: string,
  sentences: readonly Sentence[],
  output: ModelOutput,
  referenceDate: Date,
): Brief {
  return finishBrief(assessItems(request, sentences, output, referenceDate), sentences);
}

/** The client wrote the same sentence twice: one item with both sources, never two. Corrections and conflicts keep their own items. */
function mergeRepeats(items: readonly BriefItem[]): BriefItem[] {
  const out: BriefItem[] = [];
  const plain = (i: BriefItem) => !i.supersededBy && !i.supersedes && !i.conflictsWith && !i.shortAnswer && !i.answers && i.status !== "Rejected";
  const linked = new Set(items.flatMap((i) => [i.supersededBy, i.derivedFrom, ...(i.supersedes ?? []), ...(i.conflictsWith ?? [])]));
  for (const i of items) {
    const words = normaliseMessage(i.clause ?? i.quote);
    const same = plain(i) && !linked.has(i.id) && words
      ? out.find((o) => plain(o) && o.decision === i.decision && o.status === i.status && o.sentenceId !== i.sentenceId && normaliseMessage(o.clause ?? o.quote) === words && normaliseMessage(o.quote) === normaliseMessage(i.quote))
      : undefined;
    if (same) same.also = [...(same.also ?? []), { sentenceId: i.sentenceId, quote: i.quote, offsets: i.offsets }];
    else out.push({ ...i });
  }
  return out;
}
