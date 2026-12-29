import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { REPLY_TTL_DAYS } from "@/lib/confirm-send";
import { InputScreen } from "@/components/InputScreen";
import { unclearCount } from "@/components/ReviewScreen";
import { StoryCard, storySteps } from "@/components/StoryTour";
import { FAQ, GEMINI_TERMS, PRIVACY, bakeryStory } from "@/components/LandingStory";
import { buildBriefDoc, EMPTY_EDITS } from "@/lib/brief-doc";
import { EXAMPLE_REQUEST } from "@/lib/example";
import { precomputedAnalysis } from "@/lib/example-precomputed";
import { countsOf, SAMPLE_SIGNER } from "@/lib/example-story";
import { toneSpans } from "@/lib/highlight";
import { DEMO_CHANGE } from "@/lib/judge-demo";
import { PILLARS, POSITIONING } from "@/lib/positioning";
import { CACHE_TTL_MS } from "@/lib/result-cache";
import { MAX_BRIEFS } from "@/lib/briefs";

const html = () =>
  renderToStaticMarkup(createElement(InputScreen, { text: "", onTextChange: () => {}, onExample: () => {}, onAnalyze: () => {}, loading: false, error: null }));
const textOf = (h: string) =>
  h
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

describe("landing page", () => {
  it("renders the hero, the highlighted preview, How it works, proof, Privacy and FAQ, with nav anchors to each", () => {
    const h = html();
    for (const id of ["how-it-works", "privacy", "faq"]) {
      expect(h).toContain(`id="${id}"`);
      expect(h).toMatch(new RegExp(`<nav aria-label="On this page"[\\s\\S]*href="#${id}"`));
    }
    const t = textOf(h);
    const order = [POSITIONING, PILLARS[0].title, "From chat to agreement.", "Your client’s words stay yours", "Questions people ask first"];
    const at = order.map((s) => t.indexOf(s));
    expect(at.every((x) => x >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    // The hero preview: the message with every verified quote highlighted by status.
    const preview = h.match(/<figure[^>]*data-brief-preview[\s\S]*?<\/figure>/)![0];
    const a = precomputedAnalysis(EXAMPLE_REQUEST)!;
    const tones = toneSpans(a.sentences, a.items).map((s) => s.tone);
    expect(new Set(tones)).toEqual(new Set(["confirmed", "unclear", "later", "out"]));
    for (const tone of tones) expect(preview).toContain(`data-tone="${tone}"`);
  });

  it("FAQ: a <details> accordion with a +/− icon, every question once", () => {
    const h = html();
    const faq = h.slice(h.indexOf('id="faq"'));
    expect(faq.match(/<details/g)).toHaveLength(FAQ.length);
    expect(faq).toContain("group-open:hidden");
    for (const [q] of FAQ) expect(textOf(faq)).toContain(q.replace(/'/g, "’"));
  });
});

describe("How it works: the example's real numbers", () => {
  it("every count, question and quote in the walkthrough matches the example run in the app", () => {
    const analysis = precomputedAnalysis(EXAMPLE_REQUEST)!;
    const doc = buildBriefDoc(analysis, EMPTY_EDITS);
    const s = bakeryStory()!;
    // The same counts the Review tab shows.
    expect(s.counts).toEqual(countsOf(analysis));
    expect(s.counts).toEqual({
      confirmed: analysis.items.filter((i) => i.status === "Confirmed").length,
      unclear: unclearCount(analysis),
      later: analysis.items.filter((i) => i.status === "Unclear").length - unclearCount(analysis),
      missing: analysis.checklist.filter((r) => r.state === "Missing").length,
      out: analysis.items.filter((i) => i.status === "OutOfScope").length,
    });
    expect(s.missing).toHaveLength(s.counts.missing);
    const ticked = doc.questions.filter((q) => q.included);
    expect(s.questions).toEqual({ drafted: doc.questions.length, ticked: ticked.length, texts: ticked.map((q) => q.text) });
    // The sample client's answer from the sign-off link: one change, the rest right.
    expect(s.confirmation.filter((c) => c.note !== null)).toEqual([{ label: DEMO_CHANGE.label, out: false, note: DEMO_CHANGE.note }]);

    // And the page shows exactly those numbers.
    const t = textOf(html());
    expect(t).toContain(`Agreed by ${SAMPLE_SIGNER}`);
    const story = t.replace(SAMPLE_SIGNER, "").slice(t.indexOf("From chat to agreement."), t.indexOf("Your client’s words stay yours"));
    expect(story).toContain(`${s.counts.confirmed} Confirmed ${s.counts.unclear} Unclear ${s.counts.later} Later ${s.counts.missing} Missing ${s.counts.out} Out of scope`);
    expect(story).toContain(`${s.questions.ticked} questions, one message · ${s.questions.drafted} drafted, you pick`);
    // No other number sneaks in.
    const allowed = new Set([...Object.values(s.counts), s.questions.ticked, s.questions.drafted].map(String));
    for (const n of story.replace(/\bS\d+\b/g, "").replace(/\b0[1-4]\b/g, "").match(/\d+/g) ?? []) expect(allowed, n).toContain(n);
  });
});

describe("FAQ and Privacy: no numbers that could drift from the data", () => {
  it("FAQ answers hold no hard-coded numbers", () => {
    for (const [q, a] of FAQ) {
      expect(q, q).not.toMatch(/\d/);
      expect(a, q).not.toMatch(/\d/);
    }
  });

  it("the privacy facts match the code: the cache lifetime, local-only briefs, the free-tier terms link", () => {
    const text = PRIVACY.map((p) => textOf(renderToStaticMarkup(createElement("p", null, p.body)))).join(" ");
    expect(text).toContain(`up to ${CACHE_TTL_MS / 3_600_000} hours`);
    for (const n of text.match(/\d+/g) ?? []) expect([String(CACHE_TTL_MS / 3_600_000), String(REPLY_TTL_DAYS)]).toContain(n);
    expect(text).toContain(`for up to ${REPLY_TTL_DAYS} days`); // a client's reply to a confirmation link
    expect(text).toContain("local storage");
    expect(text).toContain("avoid pasting confidential or personal details");
    expect(renderToStaticMarkup(createElement("p", null, PRIVACY.at(-1)!.body))).toContain(`href="${GEMINI_TERMS}"`);
    expect(MAX_BRIEFS).toBeGreaterThan(0); // briefs.ts is the store the "this browser" claim rests on
  });
});

describe("the six-step story, opened from the landing page", () => {
  const steps = storySteps(bakeryStory()!);
  const card = (step: number) => textOf(renderToStaticMarkup(createElement(StoryCard, { story: bakeryStory()!, step, onStep: () => {}, onLeave: () => {} })));
  it("its link promises a minute, and Pause is there while it plays", () => {
    expect(textOf(html())).toContain("Watch the 60-second story");
    const playing = (mode: "playing" | "paused", step = 0) => textOf(renderToStaticMarkup(createElement(StoryCard, { story: bakeryStory()!, step, onStep: () => {}, onLeave: () => {}, play: { mode, onToggle: () => {}, onTimeUp: () => {} } })));
    expect(playing("playing")).toMatch(/Next\s+Pause/);
    expect(playing("paused")).toMatch(/Next\s+Play/);
    // Nothing left to pause on the last step, and no button at all when it can't play.
    expect(playing("playing", steps.length - 1)).not.toMatch(/Pause|Play/);
    expect(card(0)).not.toMatch(/Pause|Play/);
  });
  it("step 3 names the checklist, and promises no more questions than it shows", () => {
    expect(card(2)).toContain("BriefReady picked the website checklist. Some things are vague and some were never mentioned. Here are the first questions, written for you as one message.");
    expect(card(2)).not.toMatch(/never mentioned \d/);
  });
  it("step 6 says what happens to anything new", () => {
    expect(card(5)).toContain("After this, anything new they ask for is checked against this agreement, as a change request with its own fee and days.");
  });
});
