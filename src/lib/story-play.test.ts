import { describe, expect, it } from "vitest";
import { bakeryStory } from "@/components/LandingStory";
import { storySteps } from "@/components/StoryTour";
import { playStory, startStory, STORY_STEP_MS, STORY_STEPS, type StoryEvent, type StoryPlay } from "./story-play";

const play = (from: StoryPlay, ...types: ("timeUp" | "toggle" | "takeOver")[]) => types.reduce<StoryPlay>((s, type) => playStory(s, { type }), from);

describe("the 60-second story plays by itself", () => {
  it("six steps of ten seconds: a minute, and as many steps as the story has", () => {
    expect(STORY_STEP_MS * STORY_STEPS).toBe(60_000);
    expect(storySteps(bakeryStory()!)).toHaveLength(STORY_STEPS);
  });
  it("one step each time the time is up, then it stops on the last", () => {
    let s = startStory(true);
    const seen = [s.step];
    while (s.mode === "playing") {
      s = play(s, "timeUp");
      if (s.mode === "playing") seen.push(s.step);
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5]);
    expect(s).toEqual({ step: 5, mode: "stopped" });
    expect(play(s, "timeUp")).toEqual(s);
  });
  it("Pause holds the step, Play goes on", () => {
    const paused = play(startStory(true), "timeUp", "toggle");
    expect(paused).toEqual({ step: 1, mode: "paused" });
    expect(play(paused, "timeUp")).toEqual(paused);
    expect(play(paused, "takeOver")).toEqual(paused);
    expect(play(paused, "toggle", "timeUp")).toEqual({ step: 2, mode: "playing" });
  });
  it("Next, Back, a key or a click inside stops it for good", () => {
    const at2 = play(startStory(true), "timeUp", "timeUp");
    for (const event of [{ type: "goTo", step: 3 }, { type: "goTo", step: 1 }, { type: "takeOver" }] as StoryEvent[]) {
      const s = playStory(at2, event);
      expect(s.mode).toBe("stopped");
      expect(play(s, "timeUp")).toEqual(s);
    }
    expect(playStory(at2, { type: "goTo", step: 9 }).step).toBe(5);
    expect(playStory(at2, { type: "goTo", step: -1 }).step).toBe(0);
  });
  it("with reduced motion it never starts", () => {
    expect(play(startStory(false), "timeUp", "timeUp")).toEqual({ step: 0, mode: "stopped" });
  });
});
