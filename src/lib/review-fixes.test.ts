import { beforeEach, describe, expect, it, vi } from "vitest";
import { linkStatus } from "./agreement";
import type { ConfirmShare } from "./confirmation";
import { keepSampleLinkId, sampleLink } from "./judge-demo";
import { stillOpen } from "./readiness";
import { confirmedName, markedLines } from "./reply-lines";
import type { BriefItem } from "./status";
import { EMPTY_EDITS } from "./brief-doc";
import { decisionRows, generateSummary } from "./brief-document";
import { precomputedAnalysis } from "./example-precomputed";
import { EXAMPLE_REQUEST } from "./example";

/** Wording and link times a reader of the final brief stumbled on. No network. */

const at = (h: number, m: number) => new Date(2026, 11, 27, h, m).toISOString();
const share = (s: Partial<ConfirmShare>) => ({ version: "a", refs: [], linkId: "x", sentAt: at(12, 0), ...s }) as ConfirmShare;
const timesOf = (s: Partial<ConfirmShare>) => linkStatus([share(s)], Date.parse(at(16, 0)))!.times;

describe("link times, in the order they happened", () => {
  it("made, seen, replied", () => {
    expect(timesOf({ seenAt: at(12, 33), receivedAt: at(12, 34) })).toMatch(/^Link made .*12:00.* · Seen .*12:33.* · Replied .*12:34/);
  });
  it("made again after the reply: last, and called that", () => {
    expect(timesOf({ sentAt: at(15, 55), seenAt: at(12, 33), receivedAt: at(12, 34) })).toMatch(/^Seen .*12:33.* · Replied .*12:34.* · Link made again .*15:55/);
  });
});

describe("the sample link", () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    return () => vi.unstubAllGlobals();
  });
  const noon = Date.parse(at(12, 0));

  it("keeps its id and the time it was made, however often the demo is opened that day", () => {
    const first = sampleLink(noon);
    expect(sampleLink(noon + 60 * 60 * 1000)).toEqual(first);
    expect(first.madeAt).toBe(at(12, 0));
  });
  it("starts over a day later, and when its time isn't known", () => {
    const first = sampleLink(noon);
    expect(sampleLink(noon + 25 * 60 * 60 * 1000).id).not.toBe(first.id);
    localStorage.setItem("briefready:sample-link-made", "");
    expect(sampleLink(noon).id).not.toBe(first.id);
  });
  it("opened as the client again: the first time stands; another link gets its own", () => {
    const first = sampleLink();
    keepSampleLinkId(first.id);
    expect(sampleLink()).toEqual(first);
    const other = "B".repeat(first.id.length);
    keepSampleLinkId(other);
    expect(sampleLink().id).toBe(other);
  });
});

describe("a “Not included” point the client marked correct", () => {
  const items = [{ id: "i1", status: "OutOfScope" }, { id: "i2", status: "Confirmed" }] as BriefItem[];
  const p = (label: string, id: string) => ({ label: `Client confirmed · ${label}`, sentenceId: "R1", confirmation: { line: "X1", action: "confirm" as const, targets: [id], label } });
  it("reads as left out, never as wanted", () => {
    expect(confirmedName(p("Online payments", "i1"), items)).toBe("No online payments");
    expect(confirmedName(p("No blog", "i1"), items)).toBe("No blog");
    expect(confirmedName(p("Payment", "i2"), items)).toBe("Payment");
    expect(markedLines([p("Online payments", "i1")], items).get("R1")).toBe("✓ marked correct as not included");
    expect(markedLines([p("Payment", "i2")], items).get("R1")).toBe("✓ marked correct");
  });
});

describe("the final brief's words", () => {
  it("names what is still open, or counts it when the list is long", () => {
    const names = (...n: string[]) => stillOpen(n.map((name) => ({ name })));
    expect(names("Order handling")).toBe("Order handling still open");
    expect(names("Pages", "Order handling", "Budget")).toBe("Pages, Order handling and Budget still open");
    expect(names("a", "b", "c", "d")).toBe("4 decisions still open before a quote");
  });
  it("a list of page names keeps its capitals in the summary", () => {
    const analysis = precomputedAnalysis(EXAMPLE_REQUEST)!;
    const rows = decisionRows(analysis, EMPTY_EDITS).map((r) => (r.key === "pages" ? { ...r, status: "Settled" as const, settledValues: ["Home, Menu, Order and Contact"] } : r));
    expect(generateSummary(analysis, rows)).toContain("Pages: Home, Menu, Order and Contact.");
  });
});
