/** The Agreed stamp. No imports: the client's page, which opens on a phone, uses it too. */

/** The same words as the agreement record: "6 of 6 points agreed", "5 of 6 points agreed, 1 changed". */
export const confirmedCount = (confirmed: number, total: number, changed = 0) => `${confirmed} of ${total} points agreed${changed ? `, ${changed} changed` : ""}`;

/** Briefs whose stamp has already landed once: it is animated only the first time. */
export const STAMPED_KEY = "briefready:stamped";
const STAMPED_MAX = 40;
type StampStorage = Pick<Storage, "getItem" | "setItem">;

function stampedBriefs(storage: StampStorage | null): string[] {
  try {
    const v: unknown = JSON.parse(storage?.getItem(STAMPED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
/** Storage missing or blocked: never animated, rather than on every visit. */
export const isFirstStamp = (storage: StampStorage | null, brief: string | undefined) => !!storage && !!brief && !stampedBriefs(storage).includes(brief);
export function rememberStamp(storage: StampStorage | null, brief: string): void {
  try {
    storage?.setItem(STAMPED_KEY, JSON.stringify([...stampedBriefs(storage).filter((b) => b !== brief), brief].slice(-STAMPED_MAX)));
  } catch {
    // Not remembered; nothing else to do.
  }
}
