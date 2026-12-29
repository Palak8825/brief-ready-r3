import type { ProjectType } from "./project-type";

/**
 * The first-visit tour and one-time hints: what they say, where they point,
 * and what is remembered in localStorage. Pure; the driver.js adapter is in
 * components/tour.ts.
 */

type TourStorage = Pick<Storage, "getItem" | "setItem">;

/**
 * Set when the Review tour auto-starts ("seen"), then "completed" or "skipped".
 * Any value, including "started"/"declined" from the old one-time offer, means
 * it never auto-starts again.
 */
export const TOUR_KEY = "briefready:tour";
export type TourOutcome = "seen" | "completed" | "skipped";

export const HINT_KEYS = {
  accept: "briefready:hint:accept",
} as const;
export type Hint = keyof typeof HINT_KEYS;

/** Every hint has a real title: driver.js would otherwise show its placeholder "Popover Title". */
export const HINT_TEXT: Record<Hint, { anchor: string; title: string; text: string }> = {
  accept: { anchor: "accept", title: "Review each update", text: "Accept or reject each update. Your brief changes only when you say so." },
};

/** Storage that throws (private mode, blocked) counts as "already answered": never nag. */
function read(storage: TourStorage | null, key: string): string | null | undefined {
  try {
    return storage ? storage.getItem(key) : undefined;
  } catch {
    return undefined;
  }
}

function write(storage: TourStorage | null, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Not remembered; nothing else to do.
  }
}

/**
 * The Review tour starts by itself once per browser: the first time any
 * brief's Review tab is shown. With storage blocked it can't be remembered, so
 * it starts at most once per page load. `?notour` (screenshots) suppresses it.
 * One gate per page load: BriefApp keeps a module-level one.
 */
export function createAutoTourGate() {
  let startedThisLoad = false;
  return {
    shouldStart(storage: TourStorage | null, { notour = false }: { notour?: boolean } = {}): boolean {
      if (notour || startedThisLoad) return false;
      const seen = read(storage, TOUR_KEY);
      // null: never seen. undefined: storage missing or blocked, so only the per-load limit applies.
      return seen === null || seen === undefined;
    },
    /** Call when it auto-starts: remembered before it ends, so closing the tab mid-tour counts too. */
    started(storage: TourStorage | null): void {
      startedThisLoad = true;
      recordTourOutcome(storage, "seen");
    },
  };
}
export type AutoTourGate = ReturnType<typeof createAutoTourGate>;

export function recordTourOutcome(storage: TourStorage | null, outcome: TourOutcome): void {
  write(storage, TOUR_KEY, outcome);
}

/**
 * The tour ended. A skip (×, "Skip tour", Esc, a click outside) at any step,
 * automatic or from "How it works", turns off every automatic overlay for good:
 * the auto tour and the one-time hints, on every tab, across reloads. Finishing
 * the automatic tour records "completed"; finishing a replay changes nothing.
 */
export function recordTourEnd(storage: TourStorage | null, { auto, completed }: { auto: boolean; completed: boolean }): void {
  if (!completed) recordTourOutcome(storage, "skipped");
  else if (auto) recordTourOutcome(storage, "completed");
}

/** True once the visitor skipped the tour: no automatic overlay shows again. */
export function overlaysOff(storage: TourStorage | null): boolean {
  return read(storage, TOUR_KEY) === "skipped";
}

/** `?notour` in the address: the tour never starts by itself (handy for screenshots). */
export const NOTOUR_PARAM = "notour";

/** True the first time only; the hint is then remembered as seen. */
export function takeHint(storage: TourStorage | null, hint: Hint): boolean {
  if (overlaysOff(storage)) return false;
  if (read(storage, HINT_KEYS[hint]) !== null) return false;
  write(storage, HINT_KEYS[hint], "seen");
  return true;
}

export interface TourStep {
  /** The value of the element's data-tour attribute. */
  anchor: string;
  title: string;
  description: string;
  /** Shown centred, without a highlight, when its element isn't on the page (e.g. before any reply). */
  floating?: boolean;
  /** Where the popover sits beside its element (desktop); phones always use below, centred. */
  /** When its element fills a wide screen, the popover sits in its empty top right corner, never over the buttons at its foot. */
  corner?: boolean;
  placement?: { side: "top" | "bottom" | "left" | "right"; align: "start" | "center" | "end" };
}

const CHECKLIST: Record<ProjectType, { name: string; others: string }> = {
  website: { name: "website", others: "Mobile app or Logo" },
  mobile_app: { name: "mobile app", others: "Website or Logo" },
  logo: { name: "logo", others: "Website or Mobile app" },
};

export const tourSelector = (anchor: string) => `[data-tour="${anchor}"]`;

/**
 * The eight Review steps for its layout: the count, the checklist, the
 * highlighted client message, the count pills beside it, the first Confirmed
 * row (naming its real sentence), Send to client, the Tools in the rail (wide
 * screens), then the Client reply tab (inviting the sample reply on the example).
 */
export function tourSteps({ isExample, confirmedSentenceId, projectType = "website" }: { isExample: boolean; confirmedSentenceId?: string; projectType?: ProjectType }): TourStep[] {
  const chip = confirmedSentenceId ?? "S2";
  return [
    {
      anchor: "scores",
      title: "How much is settled",
      description: "Decisions clear enough to build from, out of all this project needs. The pills beside it count each status.",
    },
    {
      anchor: "checklist",
      title: "Project checklist",
      // "Picked the website checklist" for a website; the same words with its own name for an app or a logo.
      description: `BriefReady picked the ${CHECKLIST[projectType].name} checklist. Change it to ${CHECKLIST[projectType].others} and the questions change; the client’s words don’t.`,
    },
    {
      anchor: "source",
      title: "The client’s message",
      description: "The client’s words are highlighted by status. Click any item to see its exact words outlined; click highlighted words to open their item.",
    },
    {
      anchor: "legend",
      title: "What the highlights mean",
      description:
        "Green = Confirmed, said clearly. Amber = Unclear, vague or hedged. Blue = Later, agreed for a later phase. Red = Out of scope, ruled out. Grey = Missing, needed but never mentioned: one line in the list.",
    },
    {
      anchor: "confirmed-row",
      title: "Exact words",
      description: `Each row quotes the client’s exact words and names its sentence, here ${chip}. Click the row to outline those words in the message and see its details.`,
    },
    {
      anchor: "questions",
      title: "Client questions",
      description: "A question for each gap, under Send to client. Tick the ones you want, then press Copy client message.",
      corner: true,
    },
    {
      anchor: "tools",
      title: "Tools",
      description:
        "Suggestions: ideas for this kind of business, never shown as the client’s words. Ask your brief: ask what the client said about anything. Decision history: every change, with its source.",
      placement: { side: "right", align: "start" },
    },
    {
      anchor: "tab-reply",
      title: "Next: the Client reply tab",
      description: `When the client answers, open this tab and paste the reply. BriefReady proposes updates; nothing changes until you accept.${
        isExample ? " Try the sample reply there." : ""
      }`,
    },
  ];
}

/**
 * Steps whose anchor isn't on the page (e.g. no Confirmed items) are skipped
 * silently, unless they float; a floating step loses its anchor instead.
 */
export function presentSteps(steps: readonly TourStep[], has: (selector: string) => boolean): TourStep[] {
  return steps.flatMap((s) => (has(tourSelector(s.anchor)) ? [s] : s.floating ? [{ ...s, anchor: "" }] : []));
}

/** Space between the top of the screen and a highlighted element's top edge. */
export const TOUR_TOP_GAP = 8;

export interface TourScrollInput {
  /** Element's top and height, in viewport pixels (getBoundingClientRect). */
  top: number;
  height: number;
  viewportHeight: number;
  scrollY: number;
  /** The bar that stays at the top of the screen, in pixels. */
  bar?: number;
}

/**
 * Where to scroll before highlighting a tour step, or null to stay put.
 * - Fully visible: no scroll.
 * - Taller than the screen, or cut off at the top: its top lands 8px below
 *   the top of the screen.
 * - Otherwise off-screen: centred, but never higher than that.
 */
export function tourScrollTop({ top, height, viewportHeight, scrollY, bar = 0 }: TourScrollInput): number | null {
  const offset = TOUR_TOP_GAP + bar;
  const room = viewportHeight - offset;
  const clear = top >= offset && top + height <= viewportHeight;
  if (clear) return null;
  const targetTop = height > room || top < offset ? offset : Math.max(offset, (viewportHeight - height) / 2);
  const next = Math.max(0, Math.round(scrollY + top - targetTop));
  return next === Math.round(scrollY) ? null : next;
}
