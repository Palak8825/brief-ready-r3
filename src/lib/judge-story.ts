/**
 * Where a judge is in the story: kept for this tab only, so coming back from the
 * app opens the same chapter with the same ticks, and the app knows to offer the
 * way back. The address (/judges#chapter-2) comes first.
 */
export const CHAPTER_KEY = "briefready:judges-chapter";
export const TICKS_KEY = "briefready:judges-ticks";
export type Chapter = 1 | 2 | 3 | 4;

export const chapterHref = (chapter: Chapter) => `/judges#chapter-${chapter}`;

const isChapter = (n: number): n is Chapter => n === 1 || n === 2 || n === 3 || n === 4;

/** "#chapter-2" → 2; null for any other address. */
export function chapterOf(hash: string): Chapter | null {
  const n = Number(/^#chapter-(\d)$/.exec(hash)?.[1]);
  return isChapter(n) ? n : null;
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

const tab = (): Storage | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null; // Storage blocked: the story starts at chapter 1.
  }
};

export function keptChapter(storage: Storage | null = tab()): Chapter | null {
  const n = Number(storage?.getItem(CHAPTER_KEY));
  return isChapter(n) ? n : null;
}

export function keepChapter(chapter: Chapter | null, storage: Storage | null = tab()): void {
  try {
    if (chapter) storage?.setItem(CHAPTER_KEY, String(chapter));
    else storage?.removeItem(CHAPTER_KEY);
  } catch {
    // Storage full or blocked: only the place in the story is lost.
  }
}

export function keptTicks(storage: Storage | null = tab()): string[] {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(TICKS_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}

export function keepTicks(ticks: Iterable<string>, storage: Storage | null = tab()): void {
  try {
    storage?.setItem(TICKS_KEY, JSON.stringify([...ticks]));
  } catch {
    // As above.
  }
}
