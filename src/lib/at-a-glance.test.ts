import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgreedStamp } from "@/components/AgreedStamp";
import { AtAGlance } from "@/components/AtAGlance";
import { ReplyPanel } from "@/components/ConfirmPage";
import { confirmedCount, isFirstStamp, rememberStamp } from "./agreed-stamp";
import { atAGlance } from "./at-a-glance";
import { EMPTY_EDITS } from "./brief-doc";
import { agreedMeera } from "./change-demo";
import type { ConfirmPayload, Mark } from "./confirm-link";
import { meeraBrief } from "./demo-precomputed";
import { withReplies } from "./reply";
import type { AnalyzeResponse } from "./types";

const meera = (await meeraBrief())!;
const replies = agreedMeera(meera.analysis, meera.title, "2026-12-28T10:00:00.000Z").replies;
const before = atAGlance(meera.analysis, EMPTY_EDITS, 5);
const answered = withReplies(meera.analysis, replies);
const after = atAGlance(answered, EMPTY_EDITS, 0, replies.sentences);
const tile = (g: typeof before, key: string) => g.tiles.find((t) => t.key === key);

describe("At a glance", () => {
  it("one chip for each source, in the order they came", () => {
    expect(before.sources.map((s) => s.label)).toEqual(["V1", "SS1", "SS2", "SS3"]);
    const plain = { ...meera.analysis, sentences: meera.analysis.sentences.map((s) => ({ ...s, source: undefined })) } as AnalyzeResponse;
    expect(atAGlance(plain, EMPTY_EDITS, 0).sources).toEqual([{ kind: "text", label: "Text" }]);
  });
  it("four facts with the client's words, and “?” for what nobody said", () => {
    expect(before.tiles.map((t) => [t.key, t.state])).toEqual([["pages", "settled"], ["launch_date", "settled"], ["payment", "settled"], ["budget", "missing"]]);
    expect(tile(before, "launch_date")).toMatchObject({ name: "Launch", value: "Before 1 Jan 2027", words: "Before New Year", quoted: true });
    expect(tile(before, "budget")).toMatchObject({ value: null, words: "Not said yet", quoted: false });
    // The value is already their words: where they are, not the same words twice.
    expect(tile(after, "budget")).toMatchObject({ value: "Around ₹30k", quoted: false });
    expect(tile(after, "budget")!.words).toMatch(/^Their words, /);
  });
  it("every value is the Brief's own, so the two can't disagree", async () => {
    const { decisionRows } = await import("./brief-document");
    const rows = decisionRows(answered, EMPTY_EDITS);
    for (const t of after.tiles) expect([t.key, t.value]).toEqual([t.key, t.key === "budget" ? "Around ₹30k" : rows.find((r) => r.key === t.key)!.value]);
  });
  it("the bar never claims more than there is", () => {
    expect(before.bar).toMatchObject({ settled: 4, total: 11, line: "4 of 11 settled · 5 to ask" });
    expect(after.bar.line).toBe("6 of 11 settled");
    for (const { bar } of [before, after]) expect(bar.settled + bar.later + bar.unclear).toBeLessThanOrEqual(bar.total);
  });
  it("contacts hidden before analysis, counted; none on a saved example", () => {
    const withPhone = (precomputed?: true) => ({ ...meera.analysis, sentences: [{ id: "S1", text: "Call +91 98765 43210 or riya@example.com", start: 0, end: 40 }], meta: { ...meera.analysis.meta, precomputed } }) as unknown as AnalyzeResponse;
    expect(atAGlance(withPhone(), EMPTY_EDITS, 0).hidden).toEqual({ count: 2, what: "1 phone number and 1 email" });
    expect(renderToStaticMarkup(createElement(AtAGlance, atAGlance(withPhone(), EMPTY_EDITS, 0)))).toContain("2 contacts hidden");
    expect(atAGlance(withPhone(true), EMPTY_EDITS, 0).hidden).toBeNull();
  });
});

describe("the Agreed stamp", () => {
  const memory = () => {
    const kept = new Map<string, string>();
    return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  };
  it("lands once for each brief, and never when that can't be remembered", () => {
    const storage = memory();
    expect(isFirstStamp(storage, "a")).toBe(true);
    rememberStamp(storage, "a");
    expect([isFirstStamp(storage, "a"), isFirstStamp(storage, "b"), isFirstStamp(null, "b"), isFirstStamp(storage, undefined)]).toEqual([false, true, false, false]);
  });
  it("says how much was confirmed, changes included", () => {
    expect([confirmedCount(6, 6), confirmedCount(5, 6, 1)]).toEqual(["6 of 6 points agreed", "5 of 6 points agreed, 1 changed"]);
    expect(renderToStaticMarkup(createElement(AgreedStamp, { parts: ["Meera"] }))).toContain('data-stamp="still"');
  });
  it("on the client's page only when they agreed to everything", () => {
    const payload = { h: "abc", title: "T", items: ["C1", "C2"].map((id) => ({ id, label: id, status: "Confirmed", quote: id })) } as unknown as ConfirmPayload;
    const sent = (marks: Record<string, Mark>, extra: Partial<ConfirmPayload> = {}) =>
      renderToStaticMarkup(createElement(ReplyPanel, { payload: { ...payload, ...extra }, marks, state: "sent", sentAt: "2026-12-28T10:00:00.000Z", name: "Meera", onSend: () => {}, onEdit: () => {}, onRest: () => {} })).replace(/<[^>]+>/g, "");
    expect(sent({ C1: { kind: "confirm" }, C2: { kind: "confirm" } } as Record<string, Mark>)).toContain("Agreed · Meera · 28 Dec 2026 · 2 of 2 points agreed");
    expect(sent({ C1: { kind: "confirm" }, C2: { kind: "change", note: "x" } } as Record<string, Mark>)).not.toContain("Agreed");
    expect(sent({ C1: { kind: "confirm" } } as Record<string, Mark>)).not.toContain("Agreed");
  });
});
