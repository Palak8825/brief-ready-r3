import { describe, expect, it } from "vitest";
import { atAGlance } from "./at-a-glance";
import { buildBrief } from "./brief";
import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { buildBriefDocument } from "./brief-document";
import { readiness } from "./readiness";
import type { Candidate } from "./schema";
import { splitSentences } from "./sentences";
import { PAYMENT_METHOD_MISSING } from "./status";
import type { AnalyzeResponse } from "./types";

const DAY = new Date(2026, 11, 20);
type Row = [label: string, decision: Candidate["decision"], modality: Candidate["modality"], sentenceId: string, quote: string];
function analysisOf(text: string, rows: Row[]): AnalyzeResponse {
  const sentences = splitSentences(text);
  const brief = buildBrief(text, sentences, { candidates: rows.map(([label, decision, modality, sentenceId, quote]) => ({ label, decision, modality, sentenceId, quote })), vagueTerms: [] }, DAY);
  return { ...brief, sentences, meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" } };
}
/** One payment line, as the AI cites it. */
const pay = (text: string) => analysisOf(text, [["Payment", "payment", "required", "S1", text.replace(/\.$/, "")]]).items[0];

describe("paying in person says how customers pay, as cash on delivery does", () => {
  it.each([
    "They pay at the studio.",
    "Customers will pay at our shop.",
    "Payment at the counter.",
    "Payment is at the clinic.",
    "Clients pay us directly at the salon.",
    "People pay in person.",
    "Guests pay on arrival.",
    "They pay at the venue.",
    "At the front desk.",
    "Payment salon pe hi hoga.",
    "Studio mein hi pay karenge.",
    "Cash only.",
  ])("“%s” is Confirmed", (text) => {
    expect(pay(text)).toMatchObject({ status: "Confirmed" });
    expect(pay(text).reasons).not.toContain(PAYMENT_METHOD_MISSING);
  });

  it.each([
    "Payment later.",
    "Not sure how they'll pay.",
    "Maybe they pay at the studio.",
    "Not sure if they'll pay at the studio.",
    "Customers can pay when they collect their orders.",
    "Customers pay after the class at the studio is booked.",
    "Payment should be easy.",
    "They should pay at the end.",
  ])("“%s” is never Confirmed", (text) => {
    expect(pay(text).status).not.toBe("Confirmed");
  });

  it("the yoga studio's message: payment is settled, no blocker for it and no question about it", () => {
    const a = analysisOf("We need a website for our yoga studio. We don't want online payments, they pay at the studio. Maybe a blog later. Budget 25k.", [
      ["Website for yoga studio", "project", "required", "S1", "We need a website for our yoga studio"],
      ["Online payments", "payment", "excluded", "S2", "We don't want online payments"],
      ["Pay at the studio", "payment", "required", "S2", "they pay at the studio"],
      ["Blog", "blog", "tentative", "S3", "Maybe a blog later"],
      ["budget 25k", "budget", "required", "S4", "Budget 25k"],
    ]);
    expect(a.items.find((i) => i.label === "Pay at the studio")).toMatchObject({ status: "Confirmed" });
    expect(a.items.find((i) => i.label === "Online payments")).toMatchObject({ status: "OutOfScope" });
    expect(a.checklist.find((r) => r.decision === "payment")).toMatchObject({ state: "Settled" });
    expect(a.questions.some((q) => q.decision === "payment")).toBe(false);
    expect(JSON.stringify(readiness(a, EMPTY_EDITS))).not.toMatch(/payment/i);
    const d = buildBriefDocument({ title: "T", date: DAY, analysis: a, doc: buildBriefDoc(a, EMPTY_EDITS), edits: EMPTY_EDITS, replies: { texts: [], sentences: [] } });
    expect(d.summary.text).toContain("Budget: 25k.");
    expect(d.summary.text).not.toMatch(/budget: budget/i);
    expect(atAGlance(a, EMPTY_EDITS, 0).tiles.find((t) => t.key === "budget")?.value).toBe("₹25k");
  });
});
