import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AskBrief } from "@/components/AskBrief";
import { logoLabels } from "@/components/ReviewScreen";
import { SuggestionsScreen } from "@/components/SuggestionsScreen";
import { atAGlance } from "./at-a-glance";
import { EMPTY_EDITS, type BriefEdits } from "./brief-doc";
import { meeraBrief } from "./demo-precomputed";
import { precomputedAnalysis } from "./example-precomputed";
import { EXAMPLE_REQUEST } from "./example";
import { withProjectType } from "./suggestions";

/** Fixes from a tour of the whole site. No network. */

const meera = (await meeraBrief())!.analysis;
const screen = (result: typeof meera, edits: BriefEdits = EMPTY_EDITS) => renderToStaticMarkup(createElement(SuggestionsScreen, { result, edits, dispatch: () => {} }));

describe("a logo has a deadline, not a launch", () => {
  const logo = withProjectType(meera, "logo");
  const date = (r: typeof meera) => r.items.find((i) => i.decision === "launch_date" && i.status === "Confirmed")!;
  it("on the item and on the tile; a website keeps Launch", () => {
    expect(date(meera).label).toMatch(/^Launch/);
    expect(date(logoLabels(logo)).label).toMatch(/^Deadline/);
    expect(date(logoLabels(logo)).quote).toBe(date(meera).quote);
    expect(logoLabels(meera)).toBe(meera);
    const tile = (r: typeof meera) => atAGlance(r, EMPTY_EDITS, 0).tiles.find((t) => t.key === "launch_date")!.name;
    expect([tile(logo), tile(meera)]).toEqual(["Deadline", "Launch"]);
  });
});

describe("Suggestions", () => {
  const pagesId = "bakery:pages";
  it("never proposes pages the client already settled", () => {
    expect(meera.checklist.find((r) => r.decision === "pages")!.state).toBe("Settled");
    expect(screen(meera)).not.toContain("Suggested pages");
    expect(screen(meera, { ...EMPTY_EDITS, suggestions: { [pagesId]: "dismissed" } })).not.toContain("Suggested pages");
  });
  it("still does while pages are open, and one you used stays to be undone", () => {
    expect(screen(precomputedAnalysis(EXAMPLE_REQUEST)!)).toContain("Suggested pages");
    expect(screen(meera, { ...EMPTY_EDITS, suggestions: { [pagesId]: "used" } })).toContain("Suggested pages");
  });
});

it("on a phone the Ask button is its icon, still named for a screen reader; a failed load says so in words", () => {
  const button = (state: "closed" | "failed") => renderToStaticMarkup(createElement(AskBrief, { state, onState: () => {}, floating: true, book: () => null as never, onOpenLine: () => {}, onOpenReview: () => {}, onAddQuestion: () => {} }));
  expect(button("closed")).toMatch(/max-sm:size-12[\s\S]*<span class="max-sm:sr-only">Ask your brief<\/span>/);
  expect(button("failed")).not.toContain("max-sm:");
});
