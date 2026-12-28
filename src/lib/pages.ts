/**
 * "Just home and contact for now" → ["Home", "Contact"]: a list of pages in
 * the client's own words, one deliverable each. Pure and careful: when any
 * part isn't a page name it knows, or the words rule something out, the
 * answer stays one line, as the client wrote it.
 */

const KNOWN =
  /^(?:home|homepage|landing|about|contact|menu|order|ordering|gallery|photos?|portfolio|services?|products?|shop|store|cart|checkout|blog|news|faqs?|testimonials?|reviews?|team|staff|doctors?|faculty|courses?|classes|admissions?|pricing|prices|rates|packages|plans|booking|bookings|appointments?|reservations?|location|locations|directions|events?|careers|jobs|offers|privacy|privacy policy|terms|login|account|projects?|clients|cakes?|treatments?|timetable|schedule)$/;

/** What comes before the names ("We just need", "5 pages:") and after them ("for now", "only"). */
const LEAD =
  /^(?:(?:yes|yeah|ok|okay|sure|haan|just|only|maybe|we|i|you|can|could|will|would|['’]d|want|need|like|to|have|get|keep|include|please|the|a|an|our|there|should|be|pages?|are|is|with|\d+|two|three|four|five|six|seven|simple|basic|sirf|bas)\b[\s:,–—-]*)+/i;
const TAIL = /(?:[\s,]*\b(?:for now|to start(?: with)?|is enough|are enough|will do|would do|only|please|chahiye|pages?|sections?|abhi|bas|too|also|as well))+\s*$/i;
const RULED_OUT = /\b(?:no|not|without|except|skip|nahi|nahin|mat|instead|or)\b|n['’]t\b/i;

const COUNTS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, do: 2, teen: 3, chaar: 4, char: 4, paanch: 5, panch: 5 };
/** "4 pages", "a four page site": how many, when no page is named. Null for a list, or a range. */
export function pageCount(words: string): number | null {
  const all = [...words.matchAll(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|do|teen|chaa?r|paa?nch)[\s-]*(?:pages?|pager)\b/gi)];
  if (all.length !== 1 || /\d\s*(?:-|–|to|or|se)\s*\d/i.test(words) || /[:,]/.test(words) || pageNames(words).length > 0) return null;
  const n = all[0][1].toLowerCase();
  return COUNTS[n] ?? (Number(n) || null);
}

/** "We want a gallery" → "gallery": the words without what comes before the name. */
export const withoutLead = (words: string) => words.replace(LEAD, "");

/** The pages listed in the words, capitalised, in the client's order; empty when it isn't a plain list. */
export function pageNames(words: string): string[] {
  const text = words.trim().replace(/[.!\s]+$/, "");
  if (!text || RULED_OUT.test(text)) return [];
  const names = text
    .split(/\s*(?:,|;|&|\+|\/|\n|\band\b|\baur\b|\bplus\b)\s*/i)
    .map((part) => part.replace(LEAD, "").replace(TAIL, "").trim())
    .filter(Boolean)
    .map((part) => part.replace(/\s+(?:us|me)$/i, "").toLowerCase());
  if (names.length === 0 || !names.every((n) => KNOWN.test(n))) return [];
  return [...new Set(names.map((n) => (/^faqs?$/.test(n) ? "FAQ" : n === "homepage" ? "Home" : n[0].toUpperCase() + n.slice(1))))];
}
