import type { BriefItem } from "./status";
import { wordsOf } from "./one-item";

/**
 * Who provides the content is two answers: the photos, and the text. "Photos
 * main bhej dunga" settles the first only, so the decision stays Unclear and
 * the next question asks for the other half. Words that name neither ("my
 * sister", "I'll send everything") or both ("the content") are left as they are.
 */

const PHOTOS = /\b(?:photos?|photographs?|photography|pics?|pictures?|images?|tasve+re?i?n?|tasvir\w*)\b/i;
const TEXT = /\b(?:texts?|write|writes|writing|written|writer|copywrit\w+|likh\w*|wording)\b/i;
/** Both halves in one word, or enough of the text to count: "content", "photos and the menu". */
const BOTH = /\b(?:content|everything|all|sab|sab\s?kuch|captions?|copy|menus?|prices?|details?|info(?:rmation)?|descriptions?|data)\b/i;

export const TEXT_OPEN = "text not covered";
export const PHOTOS_OPEN = "photos not covered";
const HALF = [TEXT_OPEN, PHOTOS_OPEN];

/** The question for the half still open. */
export const contentQuestion = (reasons: readonly string[]): string | null =>
  reasons.includes(TEXT_OPEN) ? "Who will write the text?" : reasons.includes(PHOTOS_OPEN) ? "Who will provide the photos?" : null;

/** The half of the content these words leave open, or null. */
export function contentGap(words: string): string | null {
  if (BOTH.test(words)) return null;
  const photos = PHOTOS.test(words);
  return photos === TEXT.test(words) ? null : photos ? TEXT_OPEN : PHOTOS_OPEN;
}

const halfOnly = (i: BriefItem) => i.status === "Unclear" && i.reasons.length > 0 && i.reasons.every((r) => HALF.includes(r));

/** Is this item one half of the content, still waiting for the other? */
export const isHalfContent = (i: BriefItem) => i.decision === "content_owner" && halfOnly(i);

/** "My nephew will write the text" after "I'll send the photos": it completes the earlier line, and doesn't replace it. */
export function addsOtherHalf(earlier: BriefItem, answer: readonly BriefItem[]): boolean {
  const gap = contentGap(wordsOf(answer));
  return isHalfContent(earlier) && gap !== null && !earlier.reasons.includes(gap);
}

/** The two halves together settle it; one alone doesn't. A choice you made yourself always does. */
export function settleContent(items: readonly BriefItem[]): BriefItem[] {
  const mine = items.filter((i) => i.decision === "content_owner" && (i.status === "Confirmed" || halfOnly(i)));
  if (mine.length === 0) return [...items];
  const gap = mine.some((i) => i.settledByYou || i.decidedValue) ? null : contentGap(wordsOf(mine));
  return items.map((i) => {
    if (!mine.includes(i)) return i;
    const reasons = i.reasons.filter((r) => !HALF.includes(r));
    return gap ? { ...i, status: "Unclear", reasons: [gap] } : { ...i, status: "Confirmed", reasons };
  });
}
