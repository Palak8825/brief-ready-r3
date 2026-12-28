import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReviewScreen } from "@/components/ReviewScreen";
import { noteParts } from "@/components/SummaryBar";
import { buildBriefDoc, EMPTY_EDITS } from "@/lib/brief-doc";
import { EXAMPLE_REQUEST } from "@/lib/example";
import { briefNoteDismissed, dismissExampleBanner } from "@/lib/example-intro";
import { precomputedAnalysis } from "@/lib/example-precomputed";

const example = precomputedAnalysis(EXAMPLE_REQUEST)!;
const review = (wide: boolean) => renderToStaticMarkup(createElement(ReviewScreen, { wide, result: example, doc: buildBriefDoc(example, EMPTY_EDITS), dispatch: () => {}, onOpenSuggestions: () => {} }));

describe("compact Review (1024 px and wider)", () => {
  const html = review(true);
  it("one bar for the summary, with one (i), and no Next step card", () => {
    expect(html).toContain("Not ready to quote");
    expect(html).toMatch(/4 blockers/);
    expect(html).toContain('aria-label="About these numbers"');
    expect(html).not.toContain("What the statuses mean");
    expect(html).not.toContain("About this count");
    expect(html).not.toContain("data-next-step");
    expect(html).not.toContain("data-detected");
  });
  it("nothing is selected on arrival; the language and the ways to send are inside Send to client", () => {
    expect(html).not.toContain("data-selected");
    const send = html.slice(html.indexOf('id="client-questions"'));
    for (const s of ["Message in", "Copy client message", "WhatsApp"]) expect(send).toContain(s);
    expect(html.indexOf("Copy client message")).toBeGreaterThan(html.indexOf('id="client-questions"'));
  });
  it("narrower screens keep their layout", () => {
    const phone = review(false);
    for (const s of ["data-next-step", "data-selected", "data-detected", "About this count"]) expect(phone).toContain(s);
    expect(phone).not.toContain("data-blockers");
  });
});

describe("the line that says what this brief is", () => {
  it("names a saved example as one, then the checklist (with its reason) and the business", () => {
    const parts = noteParts(example);
    expect(parts.map((p) => p.text)).toEqual(["Example", "saved AI result", "Website", "Business: Bakery"]);
    expect(parts[1].tip).toContain("Your own text uses live AI");
    expect(parts[2].tip).toContain("website");
    expect(noteParts({ ...example, meta: { ...example.meta, precomputed: false } }).map((p) => p.text)).toEqual(["Website", "Business: Bakery"]);
  });
  it("is closed for one brief only, and blocked storage never breaks the page", () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
    dismissExampleBanner(storage, "one");
    expect(briefNoteDismissed(storage, "one")).toBe(true);
    expect(briefNoteDismissed(storage, "two")).toBe(false);
    expect(briefNoteDismissed({ ...storage, getItem: () => { throw new Error("blocked"); } }, "one")).toBe(false);
  });
});
