import { describe, expect, it } from "vitest";
import {
  createAutoTourGate,
  HINT_KEYS,
  HINT_TEXT,
  overlaysOff,
  presentSteps,
  recordTourEnd,
  recordTourOutcome,
  takeHint,
  TOUR_TOP_GAP,
  TOUR_KEY,
  tourScrollTop,
  tourSelector,
  tourSteps,
} from "./tour";

function memory(): Pick<Storage, "getItem" | "setItem"> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const blocked = {
  getItem: (): string | null => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

describe("guided tour: starts by itself once per browser", () => {
  it("first brief open → starts once; a second open (a new page load, same browser) → no tour", () => {
    const s = memory();
    const firstLoad = createAutoTourGate();
    expect(firstLoad.shouldStart(s)).toBe(true);
    firstLoad.started(s);
    expect(s.data.get(TOUR_KEY)).toBe("seen");
    expect(firstLoad.shouldStart(s)).toBe(false);
    expect(createAutoTourGate().shouldStart(s)).toBe(false);
  });

  it("skipped or completed is remembered: never again", () => {
    for (const outcome of ["skipped", "completed"] as const) {
      const s = memory();
      recordTourOutcome(s, outcome);
      expect(s.data.get(TOUR_KEY)).toBe(outcome);
      expect(createAutoTourGate().shouldStart(s)).toBe(false);
    }
  });

  it("a choice from the old one-time offer ('started', 'declined') also counts as seen", () => {
    for (const old of ["started", "declined"]) {
      const s = memory();
      s.data.set(TOUR_KEY, old);
      expect(createAutoTourGate().shouldStart(s)).toBe(false);
    }
  });

  it("storage blocked or missing: at most once per page load, never a throw", () => {
    for (const storage of [blocked, null]) {
      const load = createAutoTourGate();
      expect(load.shouldStart(storage)).toBe(true);
      expect(() => load.started(storage)).not.toThrow();
      expect(load.shouldStart(storage)).toBe(false);
      expect(createAutoTourGate().shouldStart(storage)).toBe(true);
    }
    expect(() => recordTourOutcome(blocked, "skipped")).not.toThrow();
  });

  it("?notour suppresses it", () => {
    const s = memory();
    const load = createAutoTourGate();
    expect(load.shouldStart(s, { notour: true })).toBe(false);
    expect(s.data.size).toBe(0);
    expect(load.shouldStart(s)).toBe(true);
  });

  it("replay from the header doesn't depend on the stored outcome: all steps are there after a skip", () => {
    const s = memory();
    recordTourOutcome(s, "skipped");
    expect(presentSteps(tourSteps({ isExample: false }), () => true)).toHaveLength(8);
  });
});

describe("skipping the tour at any step ends every automatic overlay, across reloads", () => {
  it("a skip of the automatic tour: no auto tour and no hint on any tab, after a reload too", () => {
    const storage = memory();
    const gate = createAutoTourGate();
    expect(gate.shouldStart(storage)).toBe(true);
    gate.started(storage);
    recordTourEnd(storage, { auto: true, completed: false });
    expect(storage.data.get(TOUR_KEY)).toBe("skipped");
    // A reload: a fresh gate, the same storage.
    const reloaded = createAutoTourGate();
    expect(reloaded.shouldStart(storage)).toBe(false);
    expect(overlaysOff(storage)).toBe(true);
    for (const hint of Object.keys(HINT_KEYS) as (keyof typeof HINT_KEYS)[]) expect(takeHint(storage, hint)).toBe(false);
  });

  it("a skip during a 'How it works' replay counts too, even after the automatic tour was completed", () => {
    const storage = memory();
    recordTourEnd(storage, { auto: true, completed: true });
    expect(storage.data.get(TOUR_KEY)).toBe("completed");
    expect(overlaysOff(storage)).toBe(false);
    recordTourEnd(storage, { auto: false, completed: false });
    expect(overlaysOff(storage)).toBe(true);
    expect(takeHint(storage, "accept")).toBe(false);
    // Finishing a later replay doesn't turn the overlays back on.
    recordTourEnd(storage, { auto: false, completed: true });
    expect(overlaysOff(storage)).toBe(true);
  });

  it("finishing the tour keeps the one-time hints; skipping never stops 'How it works' (it doesn't read storage)", () => {
    const storage = memory();
    recordTourEnd(storage, { auto: true, completed: true });
    expect(takeHint(storage, "accept")).toBe(true);
    expect(takeHint(storage, "accept")).toBe(false);
  });
});

describe("tour steps", () => {
  it("eight steps top down: scores, checklist, source, legend (beside the message), first Confirmed row, questions, tools, then 'Next: the Client reply tab'", () => {
    const steps = tourSteps({ isExample: false, confirmedSentenceId: "S2" });
    expect(steps.map((s) => s.anchor)).toEqual(["scores", "checklist", "source", "legend", "confirmed-row", "questions", "tools", "tab-reply"]);
    expect(steps[7].title).toBe("Next: the Client reply tab");
    expect(steps.map((s) => s.description)).toEqual([
      "Decisions clear enough to build from, out of all this project needs. The pills beside it count each status.",
      "BriefReady picked the website checklist. Change it to Mobile app or Logo and the questions change; the client’s words don’t.",
      "The client’s words are highlighted by status. Click any item to see its exact words outlined; click highlighted words to open their item.",
      "Green = Confirmed, said clearly. Amber = Unclear, vague or hedged. Blue = Later, agreed for a later phase. Red = Out of scope, ruled out. Grey = Missing, needed but never mentioned: one line in the list.",
      "Each row quotes the client’s exact words and names its sentence, here S2. Click the row to outline those words in the message and see its details.",
      "A question for each gap, under Send to client. Tick the ones you want, then press Copy client message.",
      "Suggestions: ideas for this kind of business, never shown as the client’s words. Ask your brief: ask what the client said about anything. Decision history: every change, with its source.",
      "When the client answers, open this tab and paste the reply. BriefReady proposes updates; nothing changes until you accept.",
    ]);
    expect(tourSelector("legend")).toBe('[data-tour="legend"]');
  });

  it("names the real sentence of the first Confirmed item, and invites the sample reply on the example", () => {
    const steps = tourSteps({ isExample: true, confirmedSentenceId: "S4" });
    expect(steps[4].description).toContain("names its sentence, here S4.");
    expect(steps[7].description).toMatch(/nothing changes until you accept\. Try the sample reply there\.$/);
  });

  it("a step whose anchor is missing is skipped silently (e.g. no Confirmed items)", () => {
    const onPage = new Set(['[data-tour="source"]', '[data-tour="legend"]', '[data-tour="scores"]', '[data-tour="questions"]', '[data-tour="tab-reply"]']);
    const steps = presentSteps(tourSteps({ isExample: false }), (sel) => onPage.has(sel));
    expect(steps.map((s) => s.anchor)).toEqual(["scores", "source", "legend", "questions", "tab-reply"]);
  });
});

describe("one-time hints", () => {
  it("each is shown once, then remembered", () => {
    const s = memory();
    expect(takeHint(s, "accept")).toBe(true);
    expect(takeHint(s, "accept")).toBe(false);
    expect([...s.data.keys()]).toEqual([HINT_KEYS.accept]);
  });

  it("each has a real title, never driver.js's placeholder 'Popover Title'", () => {
    // The Brief tab's popover hint is gone: the guided tour covers the Brief tab.
    expect(Object.values(HINT_TEXT).map((h) => h.title)).toEqual(["Review each update"]);
    for (const step of [...Object.values(HINT_TEXT), ...tourSteps({ isExample: true })]) {
      expect(step.title.trim()).not.toBe("");
      expect(step.title).not.toBe("Popover Title");
    }
  });

  it("are not shown when storage can't remember them", () => {
    expect(takeHint(null, "accept")).toBe(false);
  });
});

describe("tour scroll before highlighting", () => {
  // Nothing is sticky at the top, so tops land 8px below the top of the screen.
  const below = TOUR_TOP_GAP;

  it("leaves a fully visible element where it is", () => {
    expect(tourScrollTop({ top: 300, height: 200, viewportHeight: 900, scrollY: 500 })).toBeNull();
  });

  it("puts the top of an element taller than the viewport just below the top of the screen", () => {
    // The questions column at 1440×900: 1600px tall, its top 300px down the viewport.
    const y = tourScrollTop({ top: 300, height: 1600, viewportHeight: 900, scrollY: 1000 });
    expect(y).toBe(1000 + 300 - below);
  });

  it("also when the tall element starts above the viewport (driver.js would leave it cut off)", () => {
    const y = tourScrollTop({ top: -500, height: 1600, viewportHeight: 900, scrollY: 1000 });
    expect(y).toBe(1000 - 500 - below);
  });

  it("brings an element whose top is cut off down to just below the top", () => {
    const y = tourScrollTop({ top: -40, height: 200, viewportHeight: 900, scrollY: 800 });
    expect(y).toBe(800 - 40 - below);
  });

  it("treats an element that fits the screen but not the space below the gap as too tall", () => {
    const y = tourScrollTop({ top: 1200, height: 895, viewportHeight: 900, scrollY: 0 });
    expect(y).toBe(1200 - below);
  });

  it("centres an element below the viewport, never higher than just below the top", () => {
    expect(tourScrollTop({ top: 1500, height: 200, viewportHeight: 900, scrollY: 0 })).toBe(1500 - 350);
    // 890px tall: centring would put its top at 5, above the gap, so it goes to 8.
    expect(tourScrollTop({ top: 1500, height: 890, viewportHeight: 900, scrollY: 0 })).toBe(1500 - below);
  });

  it("on phones the offset is the same gap", () => {
    const y = tourScrollTop({ top: -100, height: 1200, viewportHeight: 844, scrollY: 600 });
    expect(y).toBe(600 - 100 - TOUR_TOP_GAP);
  });

  it("never scrolls above the page top, and skips a no-op scroll", () => {
    expect(tourScrollTop({ top: 5, height: 2000, viewportHeight: 900, scrollY: 0 })).toBeNull();
    expect(tourScrollTop({ top: -25, height: 2000, viewportHeight: 900, scrollY: 30 })).toBe(0);
  });
});
