import { describe, expect, it } from "vitest";
import { buildBrief } from "./brief";
import { defaultTitle } from "./briefs";
import { isLeftToYou } from "./decide";
import type { Candidate } from "./schema";
import { splitRequest } from "./speakers";
import { splitSentences, type Sentence } from "./sentences";
import type { AnalyzeResponse } from "./types";

const DAY = new Date(2026, 11, 29);
type Row = [label: string, decision: Candidate["decision"], modality: Candidate["modality"], sentenceId: string, quote: string];
function analysisOf(text: string, rows: Row[], vague: [string, string][] = [], sentences: Sentence[] = splitSentences(text)): AnalyzeResponse {
  const brief = buildBrief(text, sentences, { candidates: rows.map(([label, decision, modality, sentenceId, quote]) => ({ label, decision, modality, sentenceId, quote })), vagueTerms: vague.map(([term, sentenceId]) => ({ term, sentenceId })) }, DAY);
  return { ...brief, sentences, meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" } };
}

describe("“u decide” is yours to decide, never a vague word", () => {
  const chat = (words: string, vague: string, rows = true) => {
    const text = `You: Any colour preference?\nPriya: ${words}`;
    const { sentences } = splitRequest(text, "You");
    return analysisOf(text, rows ? [["Visual and style", "visual_style", "required", "S2", words]] : [], [[vague, "S2"]], sentences);
  };
  it.each(["u decide", "you decide", "aap decide karo", "jo theek lage", "up to you", "jo aapko theek lage"])("“%s”, flagged as vague by the AI", (words) => {
    for (const a of [chat(words, words), chat(words, words.toUpperCase()), chat(words, words, false)]) {
      expect(a.items).toHaveLength(1);
      expect(isLeftToYou(a.items[0])).toBe(true);
      expect(a.items[0].reasons.filter((r) => r.startsWith("vague"))).toEqual([]);
      expect(a.vagueTerms).toEqual([]);
      expect(a.questions.map((q) => q.text).join(" ")).not.toMatch(/mean to you|sites you like|you said/i);
    }
  });
  it("a vague word beside it is still asked about", () => {
    const text = "We want a modern website, u decide the colours.";
    const a = analysisOf(text, [["Modern", "visual_style", "required", "S1", "modern website"]], [["modern", "S1"], ["u decide", "S1"], ["modern website, u decide", "S1"]]);
    expect(a.vagueTerms.map((t) => t.term)).toEqual(["modern", "modern website, u decide"]);
  });
});

describe("a brief is named after what is made and for whom", () => {
  const title = (text: string, sentences?: Sentence[], extra: Partial<AnalyzeResponse> = {}) => defaultTitle(text, { ...analysisOf(text, [], [], sentences), ...extra });
  it.each([
    ["Need an Android and iOS app for my gym. Members should book classes.", "Mobile app for gym"],
    ["We need a website for our interior design firm.", "Website for interior design firm"],
    ["Chai cafe ke liye logo chahiye.", "Logo for Chai cafe"],
    ["Hi bhaiya, bakery ke liye website chahiye.", "Website for bakery"],
    ["Mujhe apni bakery ke liye website chahiye.", "Website for bakery"],
    ["Website for my salon and spa please", "Website for salon"],
  ])("“%s” → “%s”", (text, name) => expect(title(text)).toBe(name));
  it("a two-sided chat: the client's lines only", () => {
    const text = "You: Is it a website for a clinic?\nPriya: No, a salon. Customers should book appointments on the website";
    expect(title(text, splitRequest(text, "You").sentences)).toBe("Website for salon");
  });
  it("says nothing it wasn't told", () => {
    for (const text of ["We need a site with a blog.", "Website for free please, with a gallery.", "Need an app for Android with a login."]) expect(title(text)).toBe("Untitled brief");
  });
  it("the AI's own reading comes first", () => {
    const a = analysisOf("Need an app for my gym.", [["Gym booking app", "project", "required", "S1", "app for my gym"]]);
    expect(defaultTitle("Need an app for my gym.", a)).toBe("Gym booking app");
  });
});

describe("a list says each value once", () => {
  it("platforms by their names", () => {
    const a = analysisOf("Need an Android app and iOS app for my gym.", [["Android app for gym", "platforms", "required", "S1", "Android app"], ["iOS app for gym", "platforms", "required", "S1", "iOS app for my gym"]]);
    expect(a.items.map((i) => i.label)).toEqual(["Platforms: Android app and iOS app"]);
  });
  it("where a logo is used, without “use on” each time", () => {
    const a = analysisOf("Logo chahiye. Instagram aur signboard pe use hoga.", [["Use on Instagram", "logo_usage", "required", "S2", "Instagram"], ["Use on signboard", "logo_usage", "required", "S2", "signboard pe use hoga"]]);
    expect(a.items.map((i) => i.label)).toEqual(["Where it will be used: Instagram and signboard"]);
  });
});
