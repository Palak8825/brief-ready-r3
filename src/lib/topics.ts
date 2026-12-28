/**
 * What a line is about, for the lines filed as "other": booking, languages, a
 * chat widget… all share that one bucket, so a later line may only replace an
 * earlier one when both are about the same thing. Pure and client-safe.
 */

const LANGUAGE = /\b(english|hindi|hinglish|marathi|tamil|telugu|kannada|gujarati|bengali|bangla|punjabi|malayalam|urdu|odia|assamese|konkani|sanskrit)\b/gi;
const LANGUAGE_WORD = /\b(?:languages?|bilingual|multi-?lingual|bhasha)\b/i;

/** "Abhi ke liye English only, Hindi later" → ["English", "Hindi"], in the client's order. */
export function languagesIn(text: string): string[] {
  return [...new Set([...text.matchAll(LANGUAGE)].map((m) => m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()))];
}

/** "English only", "website in Hindi", "Hindi nahi chahiye": the site's language, not an English class or a Hindi song. */
const LANGUAGE_CHOICE = /\b(?:only|sirf|just|languages?|bilingual|site|website|app|pages?|content|text|version|later|first|both|dono|bhi|nahi|nahin|no|not|don['’]?t|chahiye|mein|baad|now|abhi|want|need|and|aur|in)\b/i;
const LANGUAGE_TAUGHT = new RegExp(String.raw`(?:${LANGUAGE.source})[\s-]+(?:class(?:es)?|lessons?|medium|teachers?|tutors?|tuitions?|songs?|schools?|courses?|breakfast|literature|speaking)\b`, "i");

/** The languages a clause asks for (or rules out) for the site; empty when they are about something else. */
export function siteLanguages(clause: string): string[] {
  if (LANGUAGE_TAUGHT.test(clause) || !LANGUAGE_CHOICE.test(clause)) return [];
  return languagesIn(clause);
}

/** Words that say nothing about the topic. */
const GENERIC = new Set(
  (
    "a an the and or but to for of at on in by with from as it its this that these those we i you they our us my your their me be is are was will would should could can do does don " +
    "not no never without won t s d ll re ve want need needs add have has like please also just only some any all too " +
    "site website web page pages app logo online customer customers client clients people user users patient patients " +
    "feature features option options system button form section support integration simple new good nice other something else " +
    "actually instead rather scratch change plan let lets start first now later today wait then maybe " +
    "abhi ke ki ka ko liye filhaal hai hain ho bhi sirf bas hi nahi nahin mat chahiye baad mein me ek aur ya se par pe language languages"
  ).split(" "),
);

function topicWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((w) => w && !GENERIC.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}

const alike = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

type Line = { label: string; quote: string };
const said = (l: Line) => `${l.label} ${l.quote}`;

/** Both name a language ("Marathi and English", "for now only English"), or share a word that says what they are about. */
export function sameTopic(a: Line, b: Line): boolean {
  const names = (l: Line) => LANGUAGE_WORD.test(said(l)) || languagesIn(said(l)).length > 0;
  if (names(a) && names(b)) return true;
  const words = topicWords(said(b));
  return topicWords(said(a)).some((w) => words.some((x) => alike(w, x)));
}

/** Exactly one of them is about a language: never the same topic. */
export function oneIsLanguage(a: Line, b: Line): boolean {
  return languagesIn(said(a)).length > 0 !== languagesIn(said(b)).length > 0;
}

/** "Sale page Eid tak", "blog section by 5 March": the part of the site a date is for, or null for the site itself. */
export function datedPart(clause: string): string | null {
  if (/\b(?:web\s?site|site|app|everything|sab\s+kuch)\b/i.test(clause)) return null;
  const parts = [...clause.matchAll(/\b([\p{L}-]+)\s+(page|section)\b/giu)].map((m) => m[0]);
  if (parts.length !== 1 || /^(?:home|landing|main|web|the|this|that|our|my|your|a|an|one|single|new|first|whole|full|each|every|per|complete|entire|is|on|of)\s/i.test(parts[0])) return null;
  return parts[0][0].toUpperCase() + parts[0].slice(1).toLowerCase();
}

export const PART_DATE_REASON = "date for one part";
export const partDateReason = (part: string) => `${PART_DATE_REASON}: ${part}`;
export const isPartDateReason = (reason: string) => reason.startsWith(`${PART_DATE_REASON}: `);
