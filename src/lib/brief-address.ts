import type { DraftStorage } from "./draft";

/**
 * The open brief is in the address (/?brief=<id>&view=reply), so a refresh,
 * Back and Forward keep your place. "/" is always the landing page; the brief
 * you had open last is offered there ("Continue: …").
 */
export const BRIEF_VIEWS = ["review", "suggestions", "reply", "brief"] as const;
export type BriefView = (typeof BRIEF_VIEWS)[number];

export interface BriefAddress {
  id: string;
  view: BriefView;
}

type Params = { get(name: string): string | null };

/** The brief and its stage from an address, or null for the landing page. An unknown stage is Review. */
export function readAddress(params: Params): BriefAddress | null {
  const id = params.get("brief");
  return id ? { id, view: BRIEF_VIEWS.find((v) => v === params.get("view")) ?? "review" } : null;
}

export const addressOf = (at: BriefAddress | null): string => (at ? `/?brief=${encodeURIComponent(at.id)}${at.view === "review" ? "" : `&view=${at.view}`}` : "/");

const LAST_KEY = "briefready:last-brief";
const DISMISSED = "dismissed";

/** The brief opened last and its stage. Kept until another is opened or the line on the landing page is dismissed. */
export function rememberLast(storage: DraftStorage | null, at: BriefAddress): void {
  try {
    storage?.setItem(LAST_KEY, addressOf(at));
  } catch {
    // Storage blocked: the landing page just doesn't offer it.
  }
}
export function forgetLast(storage: DraftStorage | null): void {
  try {
    storage?.setItem(LAST_KEY, DISMISSED);
  } catch {
    // The same.
  }
}
/**
 * Null when there is none, it was dismissed, or it was deleted since. Briefs saved before this browser
 * noted which one was open last: the one changed last.
 */
export function lastBrief(storage: DraftStorage | null, briefs: readonly { id: string; title: string; updatedAt: string }[]): { title: string; href: string } | null {
  try {
    if (!storage) return null;
    const noted = storage.getItem(LAST_KEY);
    const newest = noted === null && briefs.length > 0 ? briefs.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a)) : null;
    const at = newest ? { id: newest.id, view: "review" as const } : readAddress(new URLSearchParams((noted ?? "").split("?")[1]));
    const brief = at && briefs.find((b) => b.id === at.id);
    return brief ? { title: brief.title, href: addressOf(at) } : null;
  } catch {
    return null;
  }
}
