/**
 * Days said as words, as a voice note writes them out: "pandrah January tak",
 * "fifteen January", "January twenty fifth". Only a day right beside a month
 * is read as a number; the client's words themselves are never changed.
 */

const DAYS: Record<string, number> = {};
const add = (n: number, words: string) => words.split(" ").forEach((w) => (DAYS[w] = n));
// Hindi, romanised, with the usual spellings.
"ek|do|teen tin|char chaar|panch paanch|chhe chhah chah|saat|aath|nau|das dus|gyarah gyara|barah bara|terah tera|chaudah chauda|pandrah pandra pandhrah|solah sola|satrah satra|atharah athara attharah|unnis unnees|bees bis|ikkis ikkees|bais baees baais|teis teyees taees|chaubis chaubees|pachis pachees pacchis|chhabbis chabbis chhabbees|sattais sattaees|atthais athais atthaees|untis untees unattis|tees tis|ikattis iktis ikatis"
  .split("|")
  .forEach((w, i) => add(i + 1, w));
"one first|two second|three third|four fourth|five fifth|six sixth|seven seventh|eight eighth|nine ninth|ten tenth|eleven eleventh|twelve twelfth|thirteen thirteenth|fourteen fourteenth|fifteen fifteenth|sixteen sixteenth|seventeen seventeenth|eighteen eighteenth|nineteen nineteenth|twenty twentieth"
  .split("|")
  .forEach((w, i) => add(i + 1, w));
add(30, "thirty thirtieth");
/** Also everyday words ("Can we do January?", "tera January"): a day only with "tak", "ko" or "se" after the month. */
const EVERYDAY = new Set(["do", "one", "second", "tera", "sola", "bara", "tin", "bis", "tis", "char"]);

const MONTH = String.raw`(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)`;
const WORD = `(?:(twenty|thirty)[\\s-]+)?(${Object.keys(DAYS).sort((a, b) => b.length - a.length).join("|")})`;
// "may" is a month only with its capital: "ten may order".
const month = (text: string) => !/^may$/.test(text);

const BEFORE = new RegExp(String.raw`\b${WORD}(\s+(?:of\s+)?)(${MONTH})\b(?=(\s+(?:tak|ko|se|ke)\b)?)`, "gi");
const AFTER = new RegExp(String.raw`\b(${MONTH})(\s+(?:the\s+)?)${WORD}\b`, "gi");

function dayOf(tens: string | undefined, word: string): number | null {
  const n = DAYS[word.toLowerCase()];
  if (!tens) return n;
  const day = (tens.toLowerCase() === "twenty" ? 20 : 30) + n;
  return n < 10 && day <= 31 ? day : null;
}

/** The text with such days as digits: "pandrah January tak" → "15 January tak". */
export function spokenDays(text: string): string {
  return text
    .replace(BEFORE, (all, tens: string | undefined, word: string, gap: string, m: string, after: string | undefined) => {
      const day = dayOf(tens, word);
      if (!day || !month(m) || (!tens && EVERYDAY.has(word.toLowerCase()) && !after)) return all;
      return `${day}${gap}${m}`;
    })
    .replace(AFTER, (all, m: string, gap: string, tens: string | undefined, word: string) => {
      const day = dayOf(tens, word);
      // "January, do hafte": after the month only English ordinals and numbers above ten are days.
      if (!day || !month(m) || (!tens && !/(?:st|nd|rd|th)$/i.test(word) && day <= 10)) return all;
      return `${m}${gap}${day}`;
    });
}
