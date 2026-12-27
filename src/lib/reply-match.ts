import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { AnalyzeError } from "./analyze";
import { callWithRetry, modelLabel, type Fallback, type ModelCall } from "./gemini";
import { REPLY_KINDS, type MatchQuestion, type MatchResult } from "./reply";
import { MODALITIES } from "./schema";
import { splitSentences, type Sentence } from "./sentences";

/**
 * Client-reply matching, server half: one model call proposes matches, code
 * verifies every quote against the exact reply and runs the same Evidence Lock
 * checks as the original request. Code can only downgrade the model's status.
 */

export const MATCH_INSTRUCTION = `You match a client's reply to the open questions a web developer asked about their website project.
You get the open questions (Q ids), what the client said about each one earlier, and the reply as numbered sentences (R1, R2, ...).
Return one match for every open question that the reply answers:
- questionId: the question's id.
- sentenceId: the reply sentence the answer is in.
- quote: copied verbatim from that sentence: an exact substring, same spelling and case, within one clause. Do not paraphrase.
- answer: what the client said, in a few plain words. Add nothing they did not say.
- label: a short requirement name for the brief, from the client's words.
- modality: "maybe", "later", "might" -> tentative; "don't want", "no X" -> excluded; "not a priority" -> weak_negative; "if", "unless", "only when", "depends on" -> conditional ("when", "once", "after" that only say when something happens, as in "pay when they collect", are not conditions); "would like" -> preferred; otherwise required.
- status: clear (answers the question directly and fully), partial (answers part of it, or leaves details open), ambiguous (unclear what they mean).
- When the client leaves a named topic to the freelancer or has no idea about it, in any language ("you decide the pages", "aap dekh lo pages ka", "logo ka pata nahi"), match it to that topic's question as partial. If no topic is named and it isn't clear which question it answers, leave it out.
- contradicts: true only if it disagrees with what the client said earlier for that question.
- vagueTerms: vague, unmeasurable words inside the quote (e.g. "ASAP", "soon", "modern", "nice"); empty if none.
- kind: what the passage does to the brief:
  answers: fills an open, missing or unclear decision.
  confirms: restates what the brief already says.
  changes: contradicts what the client said earlier.
  refines: adds a new requirement or preference on top of an existing item ("the Projects page should have filters by category"); the existing item stays.
  later: not for the first version ("not in the first version", "later once the site is running", "after launch").
  reopens: reconsiders a SETTLED or ruled-out decision without settling it: "maybe", "might", "not sure", a new constraint on it, or "let's discuss". Give every passage of that reconsideration this kind, including one that first restates the decision.
  none: context or small talk with no requirement ("I saw the first design", "It's nice").
Rules:
- A reply may answer several questions, and one passage may answer more than one question: return one match per question and passage.
- When several passages answer the same question (one says what they already have, a later one asks you to choose), return a match for each passage. Do not merge them into one quote.
- Leave out every question the reply does not address. Never force a match when the connection is uncertain.
- Never infer an answer from context or assumptions. Ignore passages unrelated to the questions.
- The questions are the developer's wording, not the client's: never use them as the client's answer.
- Entries marked SETTLED are decisions the client already settled. Match a passage to one when it changes that decision, or when it agrees with it, repeats it, or says "yes", "that's right" or "fine" about it: that counts as restating it. Otherwise leave it out.
  Example: SETTLED payment, client said earlier "we'll take cash at the counter"; reply "Yes, cash at the counter is fine" -> match that entry, status clear.
- Entries marked NOT YET IN BRIEF are decisions with no question yet (e.g. delivery area). Match a passage to one only when it says something about that decision.
- NEW is for a requirement no other entry covers: a new feature, a detail of an existing page, a link. Passages about the same item share the same label; different items get different labels. Online ordering, table reservations and online registration are different features: never match one to another's entry.
- If the reply answers nothing, return an empty list.`;

export const matchOutputSchema = z.object({
  matches: z.array(
    z.object({
      questionId: z.string(),
      sentenceId: z.string(),
      quote: z.string(),
      answer: z.string(),
      label: z.string(),
      modality: z.enum(MODALITIES),
      status: z.enum(["clear", "partial", "ambiguous"]),
      contradicts: z.boolean(),
      vagueTerms: z.array(z.string()),
      kind: z.enum(REPLY_KINDS).optional(),
    }),
  ),
});

export type MatchOutput = z.infer<typeof matchOutputSchema>;

// The checks themselves are pure and client-safe (reply-verify.ts); re-exported for the route and tests.
export { applyModelStatus, codeStatus, verifyMatches } from "./reply-verify";
import { verifyMatches } from "./reply-verify";

/** Gemini `responseSchema` mirroring `matchOutputSchema`. Keep the two in sync. */
export const geminiMatchSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    matches: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          questionId: { type: Type.STRING, description: "Question id, e.g. Q3" },
          sentenceId: { type: Type.STRING, description: "Reply sentence id, e.g. R2" },
          quote: { type: Type.STRING, description: "Exact substring of that reply sentence" },
          answer: { type: Type.STRING, description: "What the client said, in a few plain words" },
          label: { type: Type.STRING, description: "Short requirement name" },
          modality: { type: Type.STRING, format: "enum", enum: [...MODALITIES] },
          status: { type: Type.STRING, format: "enum", enum: ["clear", "partial", "ambiguous"] },
          contradicts: { type: Type.BOOLEAN },
          vagueTerms: { type: Type.ARRAY, items: { type: Type.STRING } },
          kind: { type: Type.STRING, format: "enum", enum: [...REPLY_KINDS] },
        },
        required: ["questionId", "sentenceId", "quote", "answer", "label", "modality", "status", "contradicts", "vagueTerms", "kind"],
        propertyOrdering: ["questionId", "sentenceId", "quote", "answer", "label", "modality", "status", "contradicts", "vagueTerms", "kind"],
      },
    },
  },
  required: ["matches"],
};

/** The reply's sentences, numbered R{first}, R{first+1}, …; offsets into the reply. */
export function replySentences(reply: string, first = 1): Sentence[] {
  return splitSentences(reply).map((s, i) => ({ ...s, id: `R${first + i}` }));
}

export function formatMatchInput(questions: readonly MatchQuestion[], sentences: readonly Sentence[]): string {
  const qs = questions.map((q) => {
    const earlier = q.evidence.length
      ? q.evidence.map((e) => `${e.sentenceId} "${e.quote}"${e.status === "OutOfScope" ? " (ruled out)" : ""}`).join("; ")
      : "nothing yet";
    const mark = q.settled ? " SETTLED" : q.dormant ? " NOT YET IN BRIEF" : "";
    return `${q.id} [${q.decision}]${mark} ${q.text}\n   Client said earlier: ${earlier}`;
  });
  return [
    "Open questions:",
    ...qs,
    "",
    "Client reply:",
    ...sentences.map((s) => `${s.id}: ${s.text}`),
  ].join("\n");
}

export function parseMatchOutput(raw: string): MatchOutput | null {
  try {
    const parsed = matchOutputSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The match call, retry included: the route's maxDuration is 30s. */
export const MATCH_BUDGET_MS = 27_000;

/**
 * One model call per reply, plus one retry on a transient error (503, 429, timeout) if it fits.
 * The retry goes to `fallback` when given (GEMINI_FALLBACK_MODEL). No review call.
 */
export async function matchReply(
  reply: string,
  questions: readonly MatchQuestion[],
  call: ModelCall,
  model: string,
  firstSentence = 1,
  referenceDate: Date = new Date(),
  fallback: Fallback | null = null,
): Promise<MatchResult> {
  const startedAt = performance.now();
  const sentences = replySentences(reply, firstSentence);
  let retries = 0;
  let usedFallback = false;
  const raw = await callWithRetry(call, formatMatchInput(questions, sentences), MATCH_BUDGET_MS, (toFallback, firstChoice) => {
    if (!firstChoice) retries++;
    usedFallback = toFallback;
  }, fallback?.call);
  const output = parseMatchOutput(raw);
  if (!output) throw new AnalyzeError(502, "AI returned an unexpected response, try again");
  const answeredBy = usedFallback && fallback ? modelLabel(fallback.model, true) : model;
  return {
    sentences,
    ...verifyMatches(reply, sentences, output, questions, referenceDate),
    meta: { model: answeredBy, ms: Math.round(performance.now() - startedAt), retries },
  };
}
