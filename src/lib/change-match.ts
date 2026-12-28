import { PROMPT_VERSION } from "./prompt-version";
import type { MatchQuestion, MatchResult } from "./reply";

/** What Meera writes a day after she agreed: the judges' chapter 4. */
export const LATER_MESSAGE = "Also add online payments na, and can we do it by 10 Jan?";

/** Saved by scripts/generate-change-fixture.ts from one run of the real reply matching. */
export interface ChangeFixture {
  promptVersion: string;
  model: string;
  reply: string;
  firstSentence: number;
  questions: MatchQuestion[];
  result: MatchResult;
}

/**
 * Meera's later message, without an AI call: only exactly that message, against
 * exactly the brief it was saved with. Anything else is a live call (null).
 * Its file is fetched only when that message is matched.
 */
export async function precomputedChange(reply: string, questions: readonly MatchQuestion[], firstSentence: number, promptVersion: string = PROMPT_VERSION): Promise<MatchResult | null> {
  if (reply !== LATER_MESSAGE) return null;
  const saved = (await import("./change-fixture.json")).default as unknown as ChangeFixture;
  if (saved.reply !== reply || saved.firstSentence !== firstSentence || saved.promptVersion !== promptVersion || JSON.stringify(questions) !== JSON.stringify(saved.questions)) return null;
  const result = structuredClone(saved.result);
  return { ...result, meta: { ...result.meta, precomputed: true } };
}
