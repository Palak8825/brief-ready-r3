/**
 * Phone numbers and email addresses never leave the browser in analysed text:
 * each is swapped for a stand-in before the request and put back in the answer.
 * A stand-in is one plain word of exactly the same length ("PhoneAxxxx"), so
 * every sentence, quote and offset still lines up. Pure and client-safe.
 *
 * Text only: a screenshot or a voice note is sent as it is, because code can't
 * read it before the AI does.
 */

/** Said beside every box whose text is sent. */
export const CONTACTS_HIDDEN = "Phone numbers and emails are hidden before analysis";
export const CONTACTS_HIDDEN_LIMIT = "not inside screenshots or voice notes";

/** An email address, or a UPI id ("palak@okaxis"). */
const EMAIL = /(?<![\w.%+-])[a-z0-9][\w.%+-]*@[a-z][a-z0-9-]*(?:\.[a-z0-9-]*[a-z0-9])*/gi;
/** A run of digits that could be a phone number: single separators only, so lists and ranges stay apart. */
const DIGITS = /(?<![\w.,])(?:\+\s?)?\(?\d+(?:\)?[ \u00a0.-]?\(?\d+)*(?![\w]|[.,]\d)/g;

function isPhone(run: string): boolean {
  const groups = run.match(/\d+/g) ?? [];
  const digits = groups.join("");
  if (run.startsWith("+")) return digits.length >= 8 && digits.length <= 15;
  // "80000 90000" or "80000-90000" is a price range.
  if (groups.length === 2 && groups.every((g) => g.endsWith("00"))) return false;
  if (groups.length > 2 && groups.every((g) => g.endsWith("0"))) return false;
  // An Indian mobile, bare or with 0 / 91 in front, in at most four groups.
  if (/^(?:0|91)?[6-9]\d{9}$/.test(digits)) return groups.length <= 4 && groups.every((g) => g.length >= 2 || g === "0");
  // A landline with its area code.
  if (/^0[1-9]\d{9}$/.test(digits)) return groups.length <= 4;
  // 555-123-4567
  return groups.length === 3 && groups[0].length === 3 && groups[1].length === 3 && groups[2].length === 4;
}

/** A, B … W, AA, AB …: no X, which pads the stand-in. */
function letters(n: number): string {
  const last = String.fromCharCode(65 + (n % 23));
  return n < 23 ? last : letters(Math.floor(n / 23) - 1) + last;
}

export interface ContactMask {
  /** The value with every phone number and email swapped, in every string inside it. */
  hide: <T>(value: T) => T;
  /** The originals put back, in every string inside the value. */
  restore: <T>(value: T) => T;
}

function everyString<T>(value: T, change: (text: string) => string): T {
  if (typeof value === "string") return change(value) as T;
  if (Array.isArray(value)) return value.map((v) => everyString(v, change)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, everyString(v, change)])) as T;
  return value;
}

/** One mask per request: the same number gets the same stand-in everywhere in it. `source` is what will be sent, so a stand-in never looks like a word already there. */
export function contactMask(source: unknown): ContactMask {
  const taken = JSON.stringify(source).toLowerCase();
  const standIns = new Map<string, string>();
  const originals = new Map<string, string>();
  const next = { Phone: 0, Mail: 0 };

  const standIn = (kind: "Phone" | "Mail", original: string): string => {
    const known = standIns.get(original);
    if (known) return known;
    let word: string;
    do word = kind + letters(next[kind]++);
    while (taken.includes(word.toLowerCase()));
    // Too short for a stand-in ("a@bc"): left as it is rather than moving every offset.
    if (word.length > original.length) return original;
    const padded = word.padEnd(original.length, "x");
    standIns.set(original, padded);
    originals.set(word.toLowerCase(), original);
    return padded;
  };

  const hideText = (text: string) => text.replace(EMAIL, (m) => standIn("Mail", m)).replace(DIGITS, (m) => (isPhone(m) ? standIn("Phone", m) : m));
  // Also when a label dropped or changed the padding: "Call PhoneA".
  const restoreText = (text: string) => text.replace(/\b((?:phone|mail)[a-w]+)x*\b/gi, (m, word: string) => originals.get(word.toLowerCase()) ?? m);

  return {
    hide: (value) => everyString(value, hideText),
    restore: (value) => (originals.size === 0 ? value : everyString(value, restoreText)),
  };
}
