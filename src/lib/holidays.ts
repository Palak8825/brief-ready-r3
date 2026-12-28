/**
 * Named days in a launch deadline ("by Republic Day", "15 August se pehle").
 * Pure, no AI. Only days with a fixed date become one. Festivals that move
 * every year (Diwali, Holi, Eid…) are only recognised, so the question can
 * name them: their date is always asked, never guessed.
 */

interface FixedDay {
  name: string;
  /** 0–11 */
  month: number;
  day: number;
  words: string;
}

const FIXED_DAYS: readonly FixedDay[] = [
  { name: "New Year", month: 0, day: 1, words: String.raw`new\s*year(?:['’]?s)?(?:\s+(?:day|eve))?|naye?\s+saal` },
  { name: "Republic Day", month: 0, day: 26, words: String.raw`republic\s+day|gantantra\s+diwas` },
  { name: "Independence Day", month: 7, day: 15, words: String.raw`independence\s+day|swatantrata\s+diwas` },
  { name: "Gandhi Jayanti", month: 9, day: 2, words: String.raw`gandhi\s+jayanth?i` },
  { name: "Christmas", month: 11, day: 25, words: String.raw`christmas|x-?mas` },
];

const MOVING = String.raw`diwali|deepavali|deepawali|holi|ganesh\s+chaturth?i|ganpati|eid(?:[\s-]+(?:ul|al)[\s-]+\w+)?|bakri?-?\s?eid|navratri|navaratri|pongal|onam|raksha\s*bandhan|rakhi`;

const BY = String.raw`by|before|till|until|no\s+later\s+than`;
const PEHLE = String.raw`p[ea]?h[ea]?le`;
/** After a name: "2027", but not "Christmas Eve", "Republic Day sale" or "Christmas week", which are other days. */
const YEAR = String.raw`(?:,?\s+(20\d\d))?(?!\s*(?:eve|week|weekend|season|sale|offers?|holidays?|vacations?|part(?:y|ies))\b)`;
const FILLER = String.raw`(?:(?:the|this|coming|upcoming)\s+)*`;

/** "2 weeks before Christmas", "not before New Year": another day than the one named. ("after", "around" and "next" never match a pattern below.) */
const OTHER_DAY = /\b(?:days?|weeks?|months?)\s+(?:before|prior)\b|\bnot\s+(?:before|by|until|till)\b/i;

const anyOf = (words: string) => new RegExp(String.raw`\b(?:${words})\b`, "i");
const MOVING_NAME = anyOf(MOVING);
const MOVING_PHRASE = new RegExp(String.raw`\b(?:(?:${BY}|on)\s+${FILLER})?(?:${MOVING})\b(?:\s+(?:tak|se\s+${PEHLE}|ke\s+${PEHLE}))?`, "i");

export interface NamedDay {
  name: string;
  /** The day itself, the next one after the reference date (YYYY-MM-DD). */
  date: string;
  /** The last day that still meets the words: the day itself, or 31 December for New Year. */
  latest: string;
  /** "on Republic Day", "republic day ko": the day itself. Otherwise a deadline. */
  exact: boolean;
  /** The words, as written ("by republic day"). */
  phrase: string;
  /** "Republic Day = 26 January". */
  means: string;
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Any holiday or festival by name, whether or not it has a fixed date. For new RegExp. */
export const DAY_NAMES = [...FIXED_DAYS.map((d) => d.words), MOVING].join("|");

const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** "in Q1", "by Q2 2027", "the first quarter": the last day of that quarter (Q1 is January to March), the next one that hasn't ended. */
const QUARTER = new RegExp(String.raw`\b(?:(?:by|in|within|during|(?:by\s+)?(?:the\s+)?end\s+of)\s+)?(?:the\s+)?(?:Q([1-4])|(first|second|third|fourth)\s+quarter)\b(?:,?\s*(?:of\s+)?(20\d\d))?(?:\s+(?:tak|mein|me)\b)?`, "i");
/** "Before Q2" or "after Q1" is another day; "early Q2" is not the end of it; "first quarter payment" isn't a time. */
const NOT_ITS_END = /\b(?:before|after|until|till|early|start(?:ing)?|beginning|mid(?:dle)?|post|not|from|since|se|baad)\b/i;
const ORDINALS = ["first", "second", "third", "fourth"];

function parseQuarter(text: string, ref: Date): NamedDay | null {
  const m = QUARTER.exec(text);
  if (!m || NOT_ITS_END.test(text) || QUARTER.test(text.slice(m.index + m[0].length))) return null;
  const q = m[1] ? Number(m[1]) : ORDINALS.indexOf(m[2].toLowerCase()) + 1;
  const month = q * 3 - 1;
  const day = q === 1 || q === 4 ? 31 : 30;
  const year = m[3] ? Number(m[3]) : ref.getFullYear() + (month < ref.getMonth() ? 1 : 0);
  const date = iso(year, month, day);
  return { name: `Q${q}`, date, latest: date, exact: false, phrase: m[0].trim(), means: `Q${q} ends ${day} ${MONTH_NAMES[month]}` };
}

/** The fixed-date day (or the end of the quarter) a launch is tied to, or null: none named, more than one, a moving festival beside it, or words that mean another day. */
export function parseNamedDay(text: string, ref: Date): NamedDay | null {
  const named = FIXED_DAYS.filter((d) => anyOf(d.words).test(text));
  if (named.length === 0 && !MOVING_NAME.test(text)) return parseQuarter(text, ref);
  if (named.length !== 1 || MOVING_NAME.test(text) || OTHER_DAY.test(text)) return null;
  const { name, month, day, words } = named[0];

  const deadline =
    new RegExp(String.raw`\b(?:${BY})\s+${FILLER}(?:${words})\b${YEAR}`, "i").exec(text) ??
    new RegExp(String.raw`\b(?:${words})\b${YEAR}\s+(?:tak|se\s+${PEHLE}|ke\s+${PEHLE})\b`, "i").exec(text);
  const on =
    deadline ??
    new RegExp(String.raw`\bon\s+${FILLER}(?:${words})\b${YEAR}`, "i").exec(text) ??
    new RegExp(String.raw`\b(?:${words})\b${YEAR}\s+(?:ko|par|pe)\b`, "i").exec(text) ??
    // The whole answer: "Republic Day", "Republic Day please".
    new RegExp(String.raw`^\W*(?:${words})\b${YEAR}(?:[\s,]+please)?\W*$`, "i").exec(text);
  if (!on) return null;
  const exact = !deadline;
  // "on New Year's Eve" is 31 December, not New Year; "by New Year's Eve" is the same deadline as "before New Year".
  if (exact && /\beve\b/i.test(on[0])) return null;

  const passed = month < ref.getMonth() || (month === ref.getMonth() && day <= ref.getDate());
  const year = on[1] ? Number(on[1]) : ref.getFullYear() + (passed ? 1 : 0);
  const date = iso(year, month, day);
  // "by New Year": live when the year starts.
  const latest = !exact && name === "New Year" ? iso(year - 1, 11, 31) : date;
  // "Before Christmas", written just after it: the next one is almost a year away, so the year is said.
  const far = Date.UTC(year, month, day) - ref.getTime() > 183 * 24 * 3600 * 1000;
  return { name, date, latest, exact, phrase: on[0].trim(), means: `${name} = ${day} ${MONTH_NAMES[month]}${far ? ` ${year}` : ""}` };
}

/** "by Diwali", "Holi tak": the words that name a festival with no fixed date, or null. */
export function movingFestival(text: string): string | null {
  return MOVING_PHRASE.exec(text)?.[0].trim() ?? null;
}
