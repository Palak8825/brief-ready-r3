import { describe, expect, it } from "vitest";
import { buildBrief } from "./brief";
import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { buildBriefDocument, documentToMarkdown } from "./brief-document";
import { atAGlance } from "./at-a-glance";
import { buildSnapshot } from "./confirmation";
import { ruledOutLabel } from "./copy";
import type { Candidate } from "./schema";
import { splitSentences } from "./sentences";
import type { AnalyzeResponse } from "./types";

const DAY = new Date(2026, 11, 20);

describe("the name of something the client ruled out", () => {
  it.each([
    ["No online payments", "Online payments"],
    ["Not a blog", "Blog"],
    ["No login needed", "Login"],
    ["Don't want a newsletter", "Newsletter"],
    ["We don’t need any app", "App"],
    ["Online payments", "Online payments"],
    ["Notifications", "Notifications"],
    ["Novelty gifts", "Novelty gifts"],
    ["Not now", "Not now"],
    ["No more than 5 pages", "No more than 5 pages"],
  ])("“%s” → “%s”", (label, name) => expect(ruledOutLabel(label)).toBe(name));
});

describe("“No online payments” from the backup model", () => {
  const text = "We need a website for our yoga studio. We don't want online payments, they pay at the studio.";
  const sentences = splitSentences(text);
  const candidates: Candidate[] = [
    { label: "Website for yoga studio", decision: "project", modality: "required", sentenceId: "S1", quote: "We need a website for our yoga studio" },
    { label: "No online payments", decision: "payment", modality: "excluded", sentenceId: "S2", quote: "We don't want online payments" },
    { label: "Pay at the studio", decision: "payment", modality: "required", sentenceId: "S2", quote: "they pay at the studio" },
  ];
  const analysis: AnalyzeResponse = { ...buildBrief(text, sentences, { candidates, vagueTerms: [] }, DAY), sentences, meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" } };
  const input = { title: "T", analysis, doc: buildBriefDoc(analysis, EMPTY_EDITS), edits: EMPTY_EDITS, replies: { texts: [], sentences: [] } };
  const document = buildBriefDocument({ ...input, date: DAY });

  it("is never refused twice: not in the summary, the table, the tile or the exports", () => {
    expect(document.summary.text).toContain("Not included: online payments.");
    expect(document.decisions.find((r) => r.key === "payment")!.value).toBe("Pay at the studio (not wanted: Online payments)");
    expect(atAGlance(analysis, EMPTY_EDITS, 0).tiles.find((t) => t.key === "payment")!.value).toBe("Pay at the studio (not wanted: Online payments)");
    expect(document.scope.outOfScope.map((l) => [l.line.text, l.quote])).toEqual([["Online payments", "We don't want online payments"]]);
    expect(documentToMarkdown(document)).not.toMatch(/no online payments/i);
  });

  it("the client's page shows the name, with their own words under it", () => {
    expect(buildSnapshot(input).items.find((i) => i.status === "OutOfScope")).toMatchObject({ label: "Online payments", quote: "We don't want online payments" });
  });
});
