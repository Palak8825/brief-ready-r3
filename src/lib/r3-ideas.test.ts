import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CheckConversation } from "@/components/MixedConversation";
import { ReviewScreen } from "@/components/ReviewScreen";
import { SuggestionsScreen } from "@/components/SuggestionsScreen";
import { buildBrief } from "./brief";
import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { CONTACTS_NOT_IN_MEDIA, contactMask, hiddenContacts } from "./contact-mask";
import type { ConversationMessage } from "./conversation";
import { BUSINESS_SUGGESTIONS, BUSINESS_TYPES, detectBusiness, type BusinessType } from "./project-type";
import { quickCheck } from "./quick-check";
import type { Candidate } from "./schema";
import { splitSentences } from "./sentences";
import { isBothAnswer, splitRequest } from "./speakers";
import { ideasHeading, openSuggestions } from "./suggestions";
import type { AnalyzeResponse } from "./types";

/** Ideas for more kinds of business, what is hidden before analysis, and things put off for later. No network. */

const NOW = new Date(2026, 11, 28, 12);
const c = (sentenceId: string, quote: string, label: string, decision: Candidate["decision"], modality: Candidate["modality"] = "required"): Candidate => ({ sentenceId, quote, label, decision, modality });
function analyse(text: string, candidates: Candidate[] = []): AnalyzeResponse {
  const { sentences } = splitRequest(text);
  return { sentences, ...buildBrief(text, sentences, { candidates, vagueTerms: [] }, NOW), meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" } };
}
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const review = (a: AnalyzeResponse) => renderToStaticMarkup(createElement(ReviewScreen, { result: a, text: a.sentences.map((s) => s.text).join(" "), doc: buildBriefDoc(a, EMPTY_EDITS), edits: EMPTY_EDITS, dispatch: () => {}, onOpenSuggestions: () => {} } as never));

describe("ideas for more kinds of business", () => {
  const of = (text: string) => detectBusiness({}, splitSentences(text), "website")?.type ?? null;

  it.each<[string, BusinessType]>([
    ["Need a website for my gym", "gym"],
    ["Site for our fitness studio in Pune", "gym"],
    ["We need a website for our restaurant", "restaurant"],
    ["Mere cafe ke liye website chahiye", "restaurant"],
    ["A site for our café", "restaurant"],
    ["Website for my coaching classes", "coaching"],
    ["I am a maths tutor and need a website", "coaching"],
    ["Boutique ke liye website banana hai", "boutique"],
    ["Website for our clothing brand", "boutique"],
    ["I'm a wedding photographer, need a website", "photographer"],
    ["We need a website for our photography business", "photographer"],
    ["Website for a real estate agency", "real_estate"],
    ["Property dealer website chahiye", "real_estate"],
    ["A website for our bakery and cafe", "bakery"],
  ])("“%s”: %s", (text, type) => expect(of(text)).toBe(type));

  it("words that only sound like one don't count", () => {
    for (const text of ["Website for our garage", "Our photographer will send the photos for the website", "The website should collect feedback", "Clothes are not our thing, website for a law firm"]) expect(of(text)).toBeNull();
  });

  it("3 to 5 ideas each, in plain words, with their own id and one list of pages", () => {
    for (const type of BUSINESS_TYPES) {
      const ideas = BUSINESS_SUGGESTIONS[type];
      expect(ideas.length).toBeGreaterThanOrEqual(3);
      expect(ideas.length).toBeLessThanOrEqual(5);
      expect(ideas.every((s) => s.id.startsWith(`${type}:`) && s.question.endsWith("?"))).toBe(true);
      expect(ideas.filter((s) => s.kind === "pages")).toHaveLength(1);
    }
  });

  it("never counted as client requirements", () => {
    const gym = analyse("Need a website for my gym.", [c("S1", "Need a website for my gym", "Gym website", "project")]);
    const garage = analyse("Need a website for my garage.", [c("S1", "Need a website for my garage", "Garage website", "project")]);
    expect(gym.suggestions!.map((s) => s.id)).toContain("gym:plans");
    expect(gym.items).toEqual([]);
    expect([gym.coverage, gym.resolution]).toEqual([garage.coverage, garage.resolution]);
  });

  it("on Review: right after what is Missing, above Send to client, and named for what they are", () => {
    const html = review(analyse("Need a website for my gym.", [c("S1", "Need a website for my gym", "Gym website", "project")]));
    const at = (words: string) => html.indexOf(words);
    expect(at("Ideas for a gym website · not client requirements")).toBeGreaterThan(at('data-line="missing"') === -1 ? at("Missing") : at('data-line="missing"'));
    expect(at("Ideas for a gym website")).toBeLessThan(at('id="client-questions"'));
    expect(ideasHeading({ projectType: { type: "logo", source: "default" } })).toBe("Ideas for a logo · not client requirements");
  });

  it("what the client already asked for is theirs, not an idea of ours", () => {
    const ask = "Website for our clinic. Show doctor profiles with timings.";
    const a = analyse(ask, [c("S2", "Show doctor profiles with timings", "Doctor profiles", "other")]);
    const ids = openSuggestions(a, EMPTY_EDITS).map((s) => s.id);
    expect(ids).not.toContain("clinic:doctors");
    expect(ids).toContain("clinic:appointments");
    expect(plain(renderToStaticMarkup(createElement(SuggestionsScreen, { result: a, edits: EMPTY_EDITS, dispatch: () => {} })))).not.toContain("A profile for each doctor");
    expect(openSuggestions(analyse("Website for our clinic."), EMPTY_EDITS).map((s) => s.id)).toContain("clinic:doctors");
  });
});

describe("what is hidden before analysis is said where it happens", () => {
  const TEXT = "Website for my shop. Call me on +91 98765 43210 or mail riya@example.com, UPI riya@okaxis.";

  it("counted by the same code that hides it, each one once", () => {
    expect(hiddenContacts(TEXT)).toBe("1 phone number, 1 email and 1 UPI ID");
    expect(hiddenContacts(`${TEXT} Again: +91 98765 43210, or 9812345678.`)).toBe("2 phone numbers, 1 email and 1 UPI ID");
    expect(hiddenContacts("Budget 80000-90000, launch 15 January 2027")).toBe("");
    const mask = contactMask(TEXT);
    expect(mask.hide(TEXT)).not.toMatch(/98765|riya@/);
  });

  it("on Check the conversation and in Review's details, only when there is something", () => {
    const check = (text: string) => plain(renderToStaticMarkup(createElement(CheckConversation, { messages: [{ id: "T1", source: "T1", kind: "text", speaker: "client", text, order: 0 }] as ConversationMessage[], onEdit: () => {}, onAnalyze: () => {} })));
    expect(check(TEXT)).toContain("Hidden before analysis: 1 phone number, 1 email and 1 UPI ID");
    expect(check("Website for my shop.")).not.toContain("Hidden before analysis:");
    expect(plain(review(analyse(TEXT)))).toContain("Hidden before analysis: 1 phone number");
    expect(plain(review(analyse("Website for my shop.")))).not.toContain("Hidden before analysis:");
    expect(CONTACTS_NOT_IN_MEDIA).toContain("Inside screenshots and voice notes they are not hidden");
  });
});

describe("the quick check: put off for later", () => {
  const lines = (text: string) => quickCheck(text, NOW)!.items.map((i) => [i.decision, i.label, i.quote, i.reasons.join("; ")]);

  it("“<thing> later”, whatever the thing is", () => {
    expect(lines("Salon website chahiye. Gift cards later.")).toEqual([["other", "Gift cards", "Gift cards later", 'deferred: "later"']]);
    expect(lines("Salon website chahiye. Chat support baad mein.").map(([, label]) => label)).toEqual(["Chat support"]);
  });

  it.each(["Talk later.", "I'll call you later.", "Baat karte hain baad mein.", "Will send details later."])("“%s” is no requirement", (words) => {
    expect(quickCheck(`Salon website with online booking. ${words}`, NOW)!.items.map((i) => i.label)).toEqual(["Online booking"]);
  });

  it("“both please”, “dono chahiye”", () => {
    for (const both of ["Both please", "dono chahiye", "dono please", "Haan dono"]) expect(isBothAnswer(both)).toBe(true);
    expect(isBothAnswer("both pages")).toBe(false);
  });
});
