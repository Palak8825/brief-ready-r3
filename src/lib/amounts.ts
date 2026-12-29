import type { Span } from "./clause";
import { DAY_NAMES } from "./holidays";

/** Amounts of money and dates as clients write them: one rule for the first message and for change requests. Rules only, no AI. */

const COUNT = "ek|do|teen|chaa?r|paa?nch|das|bees|pachc?h?ees|tees|pachaas|sau|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|a|half";
const UNIT = String.raw`k|thousand|hazaa?r|lakhs?|lacs?|crores?|cr`;
const AMOUNTS: readonly RegExp[] = [
  /(?:₹|\b(?:rs|inr)\b\.?)\s*\d[\d,.]*(?:\s*(?:k|thousand|hazaa?r|lakhs?|lacs?|crores?|cr|l)\b)?/gi,
  new RegExp(String.raw`\b\d[\d,.]*\s*(?:-\s*\d[\d,.]*\s*)?(?:${UNIT}|rupees?|rupaye?|rs|bucks)\b`, "gi"),
  new RegExp(String.raw`\b(?:(?:${COUNT})\s+)+(?:thousand|hazaa?r|lakhs?|lacs?|crores?)\b`, "gi"),
  /\bbudget\b\D{0,24}\d[\d,.]*/gi,
  // "make it 25000", "18,500": never a year, and never part of a phone number.
  /(?<![\d+/.:-]|\d\s)(?!(?:19|20)\d\d\b)(?:\d{1,3}(?:,\d{2,3})+|\d{4,7})(?![\d/:]|[\s-]?\d)/g,
];

const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
/** Every word but "may" and "march", which are also verbs. */
const PLAIN_MONTH = "january|february|april|june|july|august|september|october|november|december";
const DAY = String.raw`\d{1,2}(?:st|nd|rd|th)?`;
const DATES: readonly RegExp[] = [
  new RegExp(String.raw`\b${DAY}\s*(?:of\s+)?(?:${MONTH})\b`, "gi"),
  new RegExp(String.raw`\b(?:${MONTH})\.?\s+${DAY}\b(?!\s*(?:${UNIT}|pages?|photos?)\b)`, "gi"),
  new RegExp(String.raw`\b(?:by|before|in|till|until|from|early|mid|late|end\s+of|start\s+of|this|next)[\s-]+(?:the\s+)?(?:${MONTH})\b`, "gi"),
  new RegExp(String.raw`\b(?:${MONTH})\s+(?:tak|mein|me|ko|se\s+p[ea]?h[ea]?le)\b`, "gi"),
  new RegExp(String.raw`\b(?:${PLAIN_MONTH})\b`, "gi"),
  new RegExp(String.raw`\b(?:${DAY_NAMES})\b`, "gi"),
  // 10/1, 10-01-2027. "24/7" is not a day.
  /(?<![\d/.-])(?!24\/7\b)(?:0?[1-9]|[12]\d|3[01])(?:\/(?:0?[1-9]|1[0-2])(?:\/(?:20)?\d\d)?|([-.])(?:0?[1-9]|1[0-2])\1(?:20)?\d\d)(?![\d/.-]\d|\d)/g,
  /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(?:tomorrow|day\s+after|kal\s+tak|parso|weekend)\b/gi,
  /\b(?:next|this|agle|is)\s+(?:week|month|year|hafte|mahine)\b|\bQ[1-4]\b/gi,
  /\b(?:by|on|before|till)\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)\b|\bthe\s+\d{1,2}(?:st|nd|rd|th)\b|\b\d{1,2}\s+tar(?:ee|i)kh\b/gi,
  /\b(?:in|within|after|about|around)\s+(?:\d{1,3}|an?|one|two|three|four|five|six|ten)(?:\s*-\s*\d{1,3})?\s+(?:more\s+)?(?:days?|weeks?|months?)\b/gi,
  /\b(?:\d{1,3}|ek|do|teen|chaa?r|paa?nch|das)\s+(?:din|dinon|hafte|mahine)\b/gi,
];

const find = (rules: readonly RegExp[], text: string): Span[] => rules.flatMap((re) => [...text.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length })));
export const amountsIn = (text: string) => find(AMOUNTS, text);
export const datesIn = (text: string) => find(DATES, text).filter((d) => !amountsIn(text).some((a) => a.start < d.end && d.start < a.end));

/** Names an amount of money, or a date or holiday. */
export const statesAmount = (text: string) => amountsIn(text).length > 0;
export const statesDate = (text: string) => datesIn(text).length > 0;
export const statesTerm = (text: string) => statesAmount(text) || statesDate(text);

/** About the whole job's price: "budget", "total", "do it in 20k", or the amount almost alone. */
export const WHOLE_PRICE = /\bbudget\b|\btotal\b|\boverall\b|\bafford\b|\bspend\b|\bkharch\w*|\b(?:do|finish|manage|make|complete)\s+(?:it|this|everything|the\s+whole\s+thing)\s+(?:in|for|within|under)\b/i;
/** About when the whole thing is ready. A date for one part ("sale page 20 March tak") is sorted out by the usual checks. */
export const WHOLE_DATE = /\b(?:launch|live|ready|deadline|deliver(?:ed)?|finish(?:ed)?|complete[d]?|done|do\s+it|make\s+it|need\s+it|want\s+it|chahiye|shift|move|postpone|prepone)\b/i;
const FILLER = /\b(?:by|on|before|till|until|tak|please|pls|na|ok|okay|and|aur|but|only|just|now|is|it|its|it['’]s|around|about|max|maximum|sirf|hai|actually|sorry|the|se|pehle|ko|mein|instead)\b/gi;
/** What is left of the clause without the amount or date: "only 20k now" → nothing. */
export function almostAlone(text: string, terms: readonly Span[]): boolean {
  const rest = [...text].map((c, i) => (terms.some((t) => i >= t.start && i < t.end) ? " " : c)).join("");
  return (rest.replace(FILLER, " ").match(/\p{L}+/gu) ?? []).length === 0;
}
