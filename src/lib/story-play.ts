/**
 * How the six-step story on the landing page plays: by itself, one step after
 * another, until the viewer takes over. Pure; the bar's animation in
 * StoryTour.tsx is the clock, so Pause keeps its place and Play goes on from it.
 */
export const STORY_STEP_MS = 10_000;
export const STORY_STEPS = 6;

export interface StoryPlay {
  /** From 0. */
  step: number;
  /** "stopped": the viewer took over, or it reached the end. Only Play starts it again. */
  mode: "playing" | "paused" | "stopped";
}

export type StoryEvent =
  /** The step's time is up. */
  | { type: "timeUp" }
  /** Pause or Play. */
  | { type: "toggle" }
  /** Next, Back or an arrow key. */
  | { type: "goTo"; step: number }
  /** A click inside the story, or any other key. */
  | { type: "takeOver" };

/** With reduced motion it never plays by itself. */
export const startStory = (canPlay: boolean): StoryPlay => ({ step: 0, mode: canPlay ? "playing" : "stopped" });

export function playStory(s: StoryPlay, event: StoryEvent): StoryPlay {
  const last = STORY_STEPS - 1;
  switch (event.type) {
    case "timeUp":
      if (s.mode !== "playing") return s;
      return s.step < last ? { ...s, step: s.step + 1 } : { ...s, mode: "stopped" };
    case "toggle":
      return { ...s, mode: s.mode === "playing" ? "paused" : "playing" };
    case "goTo":
      return { step: Math.min(Math.max(event.step, 0), last), mode: "stopped" };
    case "takeOver":
      return s.mode === "playing" ? { ...s, mode: "stopped" } : s;
  }
}
