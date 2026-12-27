import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeRequest } from "./analyze";
import { actualOf, dateRight, measures, scoreCase, type EvalActual, type EvalCase, type EvalRun } from "./eval-score";

const json = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;
const labels = json<{ about: string; cases: EvalCase[] }>("data/eval/cases.json");

const actual = (a: Partial<EvalActual>): EvalActual => ({ id: "x", model: "m", ms: 1, brief: true, states: {}, dates: {}, items: [], ...a });
const label = (c: Partial<EvalCase>): EvalCase => ({ id: "x", category: "English", text: "", expect: {}, ...c });

describe("a date with a boundary", () => {
  const before = { dates: { launch_date: "2027-12-25" }, boundaries: { launch_date: "before" } } as const;
  const by = { ...before, boundaries: { launch_date: "by" } } as const;
  const last = (latest: string) => ({ dates: { launch_date: "2027-12-25" }, latest: { launch_date: latest } });

  it("“before 25 December” is right only when the 25th itself is too late; “by” only when it still counts", () => {
    expect(dateRight(before, last("2027-12-24"), "launch_date")).toBe(true);
    expect(dateRight(before, last("2027-12-25"), "launch_date")).toBe(false);
    expect(dateRight(by, last("2027-12-25"), "launch_date")).toBe(true);
    expect(dateRight(by, last("2027-12-24"), "launch_date")).toBe(false);
  });

  it("another day is wrong with any boundary, and a label without one checks the day only", () => {
    expect(dateRight(before, { dates: { launch_date: "2027-12-20" }, latest: { launch_date: "2027-12-19" } }, "launch_date")).toBe(false);
    expect(dateRight({ dates: before.dates }, last("2027-12-24"), "launch_date")).toBe(true);
  });

  it("a miss says why", () => {
    const s = scoreCase(label({ expect: { launch_date: "settled" }, ...before }), actual({ states: { launch_date: "settled" }, ...last("2027-12-25") }));
    expect(s.rows[0]).toMatchObject({ ok: false, note: "the date should be before 2027-12-25, not on it" });
    expect(s.passed).toBe(false);
  });
});

describe("things put off for later", () => {
  const c = label({ later: ["UPI"] });
  const upi = { label: "UPI payment", quote: "UPI baad mein" };

  it("right only when the brief lists it under Later", () => {
    expect(scoreCase(c, actual({ later: [upi] })).rows).toEqual([{ thing: true, decision: "UPI", expected: "later", actual: "later", ok: true }]);
    expect(scoreCase(c, actual({ items: [{ ...upi, decision: "payment", status: "Unclear" }] })).rows[0]).toMatchObject({ actual: "unclear", ok: false });
    expect(scoreCase(c, actual({})).rows[0]).toMatchObject({ actual: "missing", ok: false });
  });

  it("whole words only: “delivery” isn't found in “deliverystuff”", () => {
    expect(scoreCase(label({ later: ["delivery"] }), actual({ later: [{ label: "deliverystuff", quote: "" }] })).passed).toBe(false);
  });
});

it("a list is settled only with every page the client agreed to", () => {
  const c = label({ text: "Home, Gallery page", expect: { pages: "settled" }, values: { pages: ["Home", "Gallery"] } });
  const page = (l: string) => ({ label: l, quote: l, decision: "pages", status: "Confirmed" });
  expect(scoreCase(c, actual({ states: { pages: "settled" }, items: [page("Gallery page")] })).rows[0]).toMatchObject({ ok: false, note: "without Home" });
  expect(scoreCase(c, actual({ states: { pages: "settled" }, items: [page("Gallery page"), page("Home")] })).passed).toBe(true);
});

describe("what a run saves", () => {
  const run = async (text: string, candidates: object[]) =>
    actualOf("x", await analyzeRequest(text, async () => JSON.stringify({ candidates, vagueTerms: [] }), "m", new Date("2026-12-27T12:00:00Z")));
  const item = (labelText: string, decision: string, quote: string, modality = "required", sentenceId = "S1") => ({ label: labelText, decision, modality, sentenceId, quote });

  it("the last day the words allow: “before New Year” ends on 31 December", async () => {
    const a = await run("Need a website before New Year.", [item("Launch", "launch_date", "before New Year")]);
    expect(a.dates.launch_date).toBe("2027-01-01");
    expect(a.latest?.launch_date).toBe("2026-12-31");
  });

  it("what is under Later, and pickup named inside online ordering", async () => {
    const a = await run("Order cakes online for pickup. Delivery later.", [item("Online ordering", "online_ordering", "Order cakes online for pickup"), item("Delivery", "fulfilment", "Delivery later", "tentative", "S2")]);
    expect(a.later?.map((l) => l.quote)).toEqual(["Delivery later"]);
    const b = await run("Customers order cakes online for pickup.", [item("Online ordering", "online_ordering", "order cakes online for pickup")]);
    expect(b.states.fulfilment).toBe("settled");
  });
});

describe("the reviewed labels", () => {
  it("48 messages, and every new field names something the message can be checked for", () => {
    expect(labels.cases).toHaveLength(48);
    for (const c of labels.cases) {
      for (const d of Object.keys(c.boundaries ?? {})) expect(c.dates?.[d], c.id).toBeDefined();
      for (const d of Object.keys(c.values ?? {})) expect(c.expect[d], c.id).toBe("settled");
      for (const l of c.later ?? []) expect(c.text.toLowerCase(), c.id).toContain(l.toLowerCase());
      // Never both labelled and left out of the count.
      for (const d of c.also ?? []) expect(c.expect[d], c.id).toBeUndefined();
    }
  });

  it("the saved run keeps the numbers it was published with, whatever the labels say now", () => {
    const own = json<{ cases: EvalCase[] }>("docs/eval/results-labels.json").cases;
    const published = readFileSync("docs/eval/results.md", "utf8");
    for (const m of measures(own, json<EvalRun>("docs/eval/results.json")).table) expect(published).toContain(`| ${m.name} | ${m.result} |`);
  });
});
