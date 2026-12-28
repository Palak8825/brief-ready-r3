import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InputScreen } from "@/components/InputScreen";
import { ReviewScreen } from "@/components/ReviewScreen";
import { buildBrief } from "@/lib/brief";
import { buildBriefDoc, EMPTY_EDITS } from "@/lib/brief-doc";
import type { Candidate, ModelOutput } from "@/lib/schema";
import { splitRequest } from "@/lib/speakers";
import type { AnalyzeResponse } from "@/lib/types";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const token = (name: string) => css.match(new RegExp(`--color-${name}: (#[0-9a-f]{6});`))![1];

/** WCAG relative luminance and contrast ratio. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const hue = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};
/** The 60% tint the message highlights use (bg-out-bg/60) over the white message box. */
const tint = (hex: string, a = 0.6) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * a + 255 * (1 - a)).toString(16).padStart(2, "0")).join("")}`;

describe("Out of scope is clearly red, apart from Unclear's amber, and passes WCAG AA", () => {
  it("red hue, well away from amber; text and underline contrast at AA", () => {
    const [bg, fg, card] = [token("out-bg"), token("out-fg"), token("out-card")];
    expect(hue(bg) < 10 || hue(bg) > 350).toBe(true);
    expect(hue(fg) < 10 || hue(fg) > 350).toBe(true);
    expect(Math.abs(hue(token("unclear-bg")) - hue(bg))).toBeGreaterThan(25);
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5); // pills
    expect(contrast(fg, card)).toBeGreaterThanOrEqual(4.5); // rows and cards
    expect(contrast(token("ink"), tint(bg))).toBeGreaterThanOrEqual(4.5); // highlighted words
    expect(contrast(fg, tint(bg))).toBeGreaterThanOrEqual(3); // the dashed underline (non-text)
  });

  it("struck Out of scope labels use the same red, not the old rust", () => {
    const src = readFileSync(new URL("./BriefScreen.tsx", import.meta.url), "utf8");
    expect(src).toContain("text-out-fg line-through decoration-out-fg");
    expect(src).not.toContain("decoration-rust");
  });
});

describe("From chat to brief: plays by itself only where it can", () => {
  const html = () =>
    renderToStaticMarkup(createElement(InputScreen, { text: "", onTextChange: () => {}, onExample: () => {}, onAnalyze: () => {}, loading: false, error: null }));

  it("server markup (no JS, reduced motion): rests on step 4, the agreement, and only that step shows; no Pause button until it can play", () => {
    const h = html();
    const walk = h.slice(h.indexOf("data-walkthrough"), h.indexOf('id="privacy"'));
    expect(walk).toContain('data-step="4"');
    expect(walk.match(/<ol data-walkthrough-steps="true"[\s\S]*?<\/ol>/)![0].match(/<li /g)).toHaveLength(4);
    for (const name of ["message", "counts", "questions"]) expect(walk).toMatch(new RegExp(`data-panel="${name}" aria-hidden="true" class="[^"]*invisible`));
    expect(walk).toMatch(/data-panel="confirmation" class="(?![^"]*invisible)/);
    expect(walk.match(/aria-current="step"/g)).toHaveLength(1);
    expect(walk).not.toContain("data-walkthrough-toggle");
  });

  it("reduced motion never plays it, and the bar animates its width only by transform", () => {
    const src = readFileSync(new URL("./LandingStory.tsx", import.meta.url), "utf8");
    expect(src).toContain("(prefers-reduced-motion: reduce)");
    expect(css).toMatch(/\.walk-progress \{/);
    expect(css.match(/@keyframes walk[\w-]* \{[\s\S]*?\n\}/)![0]).toMatch(/transform: scaleX\(/);
  });

  it("the steps still to come are grey by colour, never faded: faded text drops below 4.5:1", () => {
    const src = readFileSync(new URL("./LandingStory.tsx", import.meta.url), "utf8");
    expect(src).not.toMatch(/\bopacity-\d|transition-opacity|animate-/);
  });
});

describe("a hedged item shows its reason in the sorted list", () => {
  it("“January 28th should work, I think” → Unclear, Tentative (“should work”) on its row (status rules unchanged)", () => {
    const TEXT = "Client: We need a site for my bakery.\nClient: End of January. January 28th should work, I think.";
    const { sentences } = splitRequest(TEXT, null);
    const s = sentences.find((x) => x.text.includes("28th"))!;
    const candidates = [
      { label: "Bakery website", decision: "project", type: "required", sentenceId: sentences[0].id, quote: "We need a site for my bakery" },
      { label: "Launch on 28 January", decision: "launch_date", type: "tentative", sentenceId: s.id, quote: "January 28th should work, I think" },
    ] as unknown as Candidate[];
    const b = buildBrief(TEXT, sentences, { candidates, vagueTerms: [] } as unknown as ModelOutput, new Date(2026, 11, 20));
    const result = { sentences, ...b, meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "done", retries: 0, reviewRetries: 0 } } as unknown as AnalyzeResponse;
    const item = b.items.find((i) => i.decision === "launch_date")!;
    expect(item.status).toBe("Unclear");
    const html = renderToStaticMarkup(createElement(ReviewScreen, { result, doc: buildBriefDoc(result, EMPTY_EDITS), dispatch: () => {} }));
    const row = html.match(new RegExp(`<li id="review-item-${item.id}"[\\s\\S]*?</li>`))![0];
    expect(row).toContain("Tentative (&quot;should work&quot;)");
    expect(row).toContain("“January 28th should work, I think”");
  });
});
