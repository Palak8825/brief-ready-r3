import { readFileSync } from "node:fs";
import { quickCheck } from "./quick-check";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NotFoundPage } from "@/components/NotFoundPage";
import { buildBrief } from "./brief";
import { EMPTY_EDITS } from "./brief-doc";
import { createBrief, EMPTY_STORE, exportBriefs, importBriefs, openingState, parseBackup } from "./briefs";
import { budgetsDiffer } from "./budget-range";
import { EXAMPLE_REQUEST } from "./example";
import { precomputedAnalysis } from "./example-precomputed";
import { carriesRequest } from "./is-request";
import { pageNames } from "./pages";
import { PROOF_CASES } from "./proof-cases";
import { runProofChecks } from "./proof-checks";
import { isRepeatedReply } from "./reply";
import type { Candidate } from "./schema";
import { splitRequest } from "./speakers";
import type { AnalyzeResponse } from "./types";

/** Dates, repeats, off-topic text, backups, and the claims on the Proof tab. No network. */

const NOW = new Date(2026, 11, 28, 12);
function analysis(text: string, candidates: Candidate[] = []): AnalyzeResponse {
  const { sentences } = splitRequest(text);
  return { sentences, ...buildBrief(text, sentences, { candidates, vagueTerms: [] }, NOW), meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" } };
}
const launch = (quote: string) => analysis(`We need a website. ${quote}.`, [{ sentenceId: "S2", quote, label: quote, decision: "launch_date", modality: "required" }]).items.find((i) => i.decision === "launch_date")!;

describe("launch dates", () => {
  it.each([
    ["Launch within six weeks", "2027-02-08"],
    ["Launch within 2 months", "2027-02-28"],
  ])("“%s”, written on 28 Dec 2026, is by %s", (words, date) => expect(launch(words)).toMatchObject({ status: "Confirmed", parsedDate: date }));

  it.each([
    ["Launch in Q1", "2027-03-31"],
    ["Launch by Q2 2027", "2027-06-30"],
    ["Launch in the third quarter", "2027-09-30"],
  ])("“%s” is by the end of that quarter: %s, and the reason says so", (words, date) => {
    const i = launch(words);
    expect(i).toMatchObject({ status: "Confirmed", parsedDate: date, launch: { kind: "deadline", latest: date } });
    expect(i.reasons.some((r) => /^named day: Q[1-4] ends /.test(r))).toBe(true);
  });

  it.each(["Launch this summer", "Launch after Q1", "Launch early Q2", "Launch in Q1 or Q2", "Launch in a while"])("“%s” names no day: Unclear, with no date guessed", (words) => {
    expect(launch(words).status).toBe("Unclear");
    expect(launch(words).parsedDate).toBeUndefined();
  });
});

describe("vague style words the AI didn't flag", () => {
  const status = (quote: string, decision: "visual_style" | "other") => analysis(`We need a website. ${quote}.`, [{ sentenceId: "S2", quote, label: quote, decision, modality: "required" }]).items.find((i) => i.decision === decision)!.status;
  it.each(["Something calm looking", "It should feel warm and cosy", "Design achha hona chahiye"])("“%s” is never Confirmed", (quote) => {
    expect(status(quote, "visual_style")).toBe("Unclear");
  });
  it("a style that can be built, and a feature with a style word, stay Confirmed", () => {
    expect(status("Navy blue with a white background", "visual_style")).toBe("Confirmed");
    expect(status("We need a simple contact form", "other")).toBe("Confirmed");
  });
});

describe("said to the freelancer, not about the site", () => {
  const read = (quote: string, decision: "other" | "order_handling") => analysis(`We need a website. ${quote}.`, [{ sentenceId: "S2", quote, label: quote, decision, modality: "required" }]);
  it("a quote to email or a number to call is never a feature", () => {
    const quote = read("Please email the quote to PhoneAxxxxx", "other");
    expect(quote.items).toEqual([]);
    expect(quote.notUsed.find((n) => n.sentenceId === "S2")?.askedYou).toBe(true);
    expect(read("reach me on WhatsApp", "order_handling").items).toEqual([]);
  });
  it("orders sent to the client's phone still are", () => {
    expect(read("message me every new order", "order_handling").items).toHaveLength(1);
    expect(read("email the invoice to customers", "other").items).toHaveLength(1);
  });
});

describe("what the AI leaves out", () => {
  it.each(["Our budget is 80000-90000", "Our budget is 80,000 to 90,000", "Budget 30 hazaar tak hai"])("a stated amount: “%s”", (said) => {
    const [i] = analysis(`We need a website. ${said}.`).items;
    expect(i).toMatchObject({ decision: "budget", status: "Confirmed", quote: said });
  });
  it.each(["If the budget allows, add 3 blog posts", "Add a blog if the budget allows 3 more pages", "What budget do 5 pages need?"])("no amount given: “%s”", (said) => {
    expect(analysis(`We need a website. ${said}.`).items.filter((i) => i.decision === "budget" && i.status === "Confirmed")).toEqual([]);
  });

  it("“ASAP” flagged as vague but not listed is still asked about, wherever it was said", () => {
    const { sentences } = splitRequest("We need a website. Launch it ASAP.");
    const a = buildBrief("We need a website. Launch it ASAP.", sentences, { candidates: [], vagueTerms: [{ term: "ASAP", sentenceId: "S2" }] }, NOW);
    expect(a.items).toMatchObject([{ decision: "launch_date", status: "Unclear", quote: "ASAP" }]);
    expect(a.questions[0].text).toBe('What date does "ASAP" mean for you?');
  });
});

describe("the quick check, when the AI can't be reached", () => {
  it("“a modern website ASAP”: the date is asked about ASAP, the style about modern", () => {
    const a = quickCheck("We need a modern website for our bakery ASAP. Customers should order cakes online.")!;
    expect(a.items.find((i) => i.decision === "launch_date")!.reasons).toContain('vague: "ASAP"');
    expect(a.items.find((i) => i.decision === "launch_date")!.reasons).not.toContain('vague: "modern"');
    expect(a.items.find((i) => i.decision === "visual_style")!.reasons).not.toContain('vague: "ASAP"');
    expect(a.questions.map((q) => q.text)).toContain('What date does "ASAP" mean for you?');
  });
});

describe("budgets and pages", () => {
  const budget = (quote: string, decision: "budget" | "visual_style" | "other", term: string) => {
    const text = `We need a website for our salon. ${quote}.`;
    const { sentences } = splitRequest(text);
    return buildBrief(text, sentences, { candidates: [{ sentenceId: "S2", quote, label: quote, decision, modality: "required" }], vagueTerms: [{ sentenceId: "S2", term }] }, NOW);
  };
  it("“around 40-50k” is an answer; “around the usual” is not", () => {
    const given = budget("Our budget is around 40-50k", "budget", "around");
    expect(given.items.find((i) => i.decision === "budget")!.status).toBe("Confirmed");
    expect(given.questions.some((q) => q.decision === "budget")).toBe(false);
    expect(budget("Our budget is around the usual", "budget", "around").items.find((i) => i.decision === "budget")!.status).toBe("Unclear");
  });
  it.each(["visual_style", "other"] as const)("“budget-friendly” is asked about as a budget, never as %s", (decision) => {
    const b = budget("Keep it budget-friendly", decision, "budget-friendly");
    expect(b.items.some((i) => i.decision === decision)).toBe(false);
    expect(b.items.find((i) => i.decision === "budget")!.status).toBe("Unclear");
  });

  it("two budgets clash only when no amount fits both", () => {
    expect([budgetsDiffer("20k", "30k"), budgetsDiffer("40-50k", "50,000 at most"), budgetsDiffer("1.5 lakh", "150000"), budgetsDiffer("small", "20k")]).toEqual([true, false, false, false]);
  });

  it("a plain list becomes one deliverable a page; anything it isn't sure of stays one line", () => {
    expect(pageNames("Just home, menu and contact for now")).toEqual(["Home", "Menu", "Contact"]);
    expect(pageNames("home, menu, no blog")).toEqual([]);
    expect(pageNames("the usual stuff")).toEqual([]);
  });
});

describe("not a request, or the same thing twice", () => {
  it("off-topic chat makes no brief; one line about the work does", () => {
    expect(carriesRequest(analysis("Hey bro, how was your weekend? Great cricket match!"))).toBe(false);
    expect(carriesRequest(analysis("How was your weekend? By the way we need a website."))).toBe(true);
    // Only your own line names a project.
    expect(carriesRequest(analysis("Client: hey, how are you\nYou: Do you need a website?\nClient: haha"))).toBe(false);
  });

  it("the same reply again is recognised, whatever its spacing; a new one is not", () => {
    expect(isRepeatedReply(" 15 january  works ", ["15 January works."])).toBe(true);
    expect(isRepeatedReply("16 January works", ["15 January works."])).toBe(false);
  });
});

describe("addresses that don't exist", () => {
  it("a brief this browser doesn't have never opens another one", () => {
    const { store } = createBrief(EMPTY_STORE, { request: EXAMPLE_REQUEST, analysis: precomputedAnalysis(EXAMPLE_REQUEST)! }, NOW);
    const opened = openingState(store, new URLSearchParams("brief=nope"));
    expect(opened).toMatchObject({ missing: true, brief: null });
    expect(openingState(store, new URLSearchParams("brief=" + store.briefs[0].id)).brief?.request).toBe(EXAMPLE_REQUEST);
  });

  it("an unknown page says the briefs are safe, and leads back", () => {
    const html = renderToStaticMarkup(createElement(NotFoundPage));
    expect(html).toContain("This page doesn’t exist");
    expect(html).toContain('href="/briefs"');
  });
});

describe("backup", () => {
  const saved = createBrief(EMPTY_STORE, { request: EXAMPLE_REQUEST, analysis: precomputedAnalysis(EXAMPLE_REQUEST)! }, NOW);

  it("every brief comes back the same in another browser, and importing twice adds nothing", () => {
    const file = parseBackup(exportBriefs(saved.store.briefs, NOW))!;
    expect(file.unreadable).toBe(0);
    const first = importBriefs(EMPTY_STORE, file.briefs);
    expect(first.count).toMatchObject({ added: 1, updated: 0, kept: 0, noRoom: 0 });
    expect(first.store.briefs[0]).toEqual({ ...saved.store.briefs[0], edits: first.store.briefs[0].edits });
    expect(first.store.briefs[0].edits).toEqual(EMPTY_EDITS);
    expect(importBriefs(first.store, file.briefs).count).toMatchObject({ added: 0, updated: 0, kept: 1 });
  });

  it("a newer copy here is never overwritten by an older file", () => {
    const newer = { ...saved.store, briefs: [{ ...saved.store.briefs[0], title: "Renamed", updatedAt: "2026-12-29T00:00:00.000Z" }] };
    expect(importBriefs(newer, saved.store.briefs).store.briefs[0].title).toBe("Renamed");
  });

  it("another file, or a damaged one, is refused", () => {
    for (const bad of ["", "hello", "{}", '{"briefs":"x"}']) expect(parseBackup(bad)).toBeNull();
  });
});

describe("the Proof tab claims only what was tested", () => {
  it("every built-in check passes", () => {
    expect(runProofChecks().filter((r) => !r.ok)).toEqual([]);
  });

  it("a check that breaks is a fail that says so", () => {
    const [r] = runProofChecks([{ id: "x", group: "", name: "", input: "", expected: "ok", run: () => { throw new Error("broken"); } }]);
    expect(r).toMatchObject({ ok: false, got: "Stopped with an error: broken" });
  });

  it("every case on the page is a line in docs/r3-testing.md", () => {
    const notes = readFileSync("docs/r3-testing.md", "utf8");
    for (const c of PROOF_CASES) expect(notes, c.name).toContain(c.doc);
  });
});
