import { describe, expect, it } from "vitest";
import { analyzeText } from "./api-client";
import { briefIdFor, DEMO_IDS, isJudgeDemo } from "./briefs";
import { PROMPT_VERSION } from "./prompt-version";
import fixtures from "./type-examples.json";
import { TYPE_EXAMPLES, typeExampleOf } from "./type-examples";

/** The mobile app and logo examples: real results, saved, so they open with no AI call. */

const noNetwork = (() => Promise.reject(new Error("no AI call here"))) as unknown as typeof fetch;

describe("one saved example per checklist", () => {
  it.each([
    ["app", "mobile_app", ["platforms", "user_accounts", "launch_date", "budget"]],
    ["logo", "logo", ["file_formats", "launch_date"]],
  ] as const)("%s: its own checklist, with no AI call, marked as saved", async (which, type, settled) => {
    const { request } = TYPE_EXAMPLES[which];
    const a = await analyzeText(request, noNetwork);
    expect(a.meta).toMatchObject({ precomputed: true, reviewStatus: "done" });
    expect(a.projectType!.type).toBe(type);
    for (const d of settled) expect(a.checklist.find((r) => r.decision === d)!.state).toBe("Settled");
    // Every quote is the client's exact words.
    for (const i of a.items) expect(request.slice(i.offsets!.start, i.offsets!.end)).toBe(i.quote);
    expect(typeExampleOf(request)).toBe(which);
    expect(briefIdFor(request, which)).toBe(DEMO_IDS[which]);
    expect(isJudgeDemo(which)).toBe(true);
  });

  it("the logo's colours, left to you in Hinglish, are never Confirmed", async () => {
    const a = await analyzeText(TYPE_EXAMPLES.logo.request, noNetwork);
    expect(a.items.find((i) => i.decision === "colours")).toMatchObject({ status: "Unclear", quote: "colours aap dekh lo" });
  });

  it("made with today's prompt, by the main model; one word changed goes to the live AI", async () => {
    expect([fixtures.promptVersion, fixtures.model]).toEqual([PROMPT_VERSION, "gemini-3.5-flash-lite"]);
    await expect(analyzeText(`${TYPE_EXAMPLES.app.request} Thanks`, noNetwork)).rejects.toThrow();
  });
});
