import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BriefsShell } from "@/components/BriefsShell";
import { BriefsDashboard } from "@/components/MyBriefs";
import { inFilter, lastActivity, standingOf, timeAgo } from "./brief-home";
import { createBrief, EMPTY_STORE, type SavedBrief } from "./briefs";
import type { ConfirmReplyRecord, ConfirmShare } from "./confirmation";
import { precomputedAnalysis } from "./example-precomputed";
import { EXAMPLE_REQUEST } from "./example";
import { EMPTY_REPLIES, type ReplyState } from "./reply";

/** My briefs as a home screen. No network. */

const at = (h: number, m = 0) => new Date(2026, 11, 27, h, m).toISOString();
const base = createBrief(EMPTY_STORE, { request: EXAMPLE_REQUEST, analysis: precomputedAnalysis(EXAMPLE_REQUEST)!, title: "Bakery" }, new Date(at(9)), "b1").brief;
const share = { version: "a", refs: [], linkId: "x", sentAt: at(10) } as unknown as ConfirmShare;
const record = (r: Partial<ConfirmReplyRecord> = {}) => ({ version: "a", receivedAt: at(12), name: "Meera", round: 1, confirmed: ["C1"], changes: [], answers: [], notMatched: [], mismatch: false, total: 1, ...r }) as ConfirmReplyRecord;
const replied = (r = record()): SavedBrief => ({
  ...base,
  lastReplyAt: at(12, 5),
  replies: { ...EMPTY_REPLIES, last: { confirmation: r } as unknown as ReplyState["last"] },
  confirmation: { shares: [share], replies: [r] },
});

describe("where a brief stands", () => {
  it("agreed once the client signed off, and still agreed with new updates waiting", () => {
    expect(standingOf(base).kind).toBe("send");
    expect(standingOf({ ...base, confirmation: { shares: [share], replies: [] } }).kind).toBe("waiting");
    expect(standingOf(replied())).toEqual({ kind: "agreed", label: "Agreed", pending: 0 });
    expect(standingOf(replied(record({ total: 2 }))).kind).not.toBe("agreed");
    const pending = { round: 2, state: "pending" } as ReplyState["proposals"][number];
    const waiting = replied();
    const withUpdates = (n: number) => standingOf({ ...waiting, replies: { ...waiting.replies, proposals: Array.from({ length: n }, () => pending) } });
    expect([withUpdates(1).label, withUpdates(3).label]).toEqual(["Agreed · 1 update", "Agreed · 3 updates"]);
    expect((["all", "waiting", "review", "agreed"] as const).filter((f) => inFilter(f, withUpdates(3)))).toEqual(["all", "review", "agreed"]);
    // Not signed off: an update waiting still comes first.
    expect(standingOf({ ...base, replies: { ...EMPTY_REPLIES, proposals: [pending] } }).kind).toBe("review");
  });
  it("each filter holds its own briefs, and All holds every one", () => {
    const agreed = standingOf(replied());
    expect((["all", "waiting", "review", "agreed"] as const).filter((f) => inFilter(f, agreed))).toEqual(["all", "agreed"]);
  });
});

describe("the last thing that happened", () => {
  it("created, link made, opened, replied: the latest one, with the client's name", () => {
    expect(lastActivity(base).text).toBe("Brief created");
    const made = { ...base, confirmation: { shares: [share], replies: [] } };
    expect(lastActivity(made)).toEqual({ text: "Sign-off link made", at: at(10) });
    expect(lastActivity({ ...made, confirmation: { ...made.confirmation, shares: [{ ...share, seenAt: at(11) }] } }).text).toBe("Client opened the link");
    expect(lastActivity(replied())).toEqual({ text: "Meera replied", at: at(12) });
    expect(lastActivity(replied(record({ name: undefined }))).text).toBe("Client replied");
  });
  it("a pasted reply has no name, and copying questions after it is newer", () => {
    expect(lastActivity({ ...base, lastReplyAt: at(12) }).text).toBe("Client replied");
    expect(lastActivity({ ...base, lastReplyAt: at(12), messageCopiedAt: at(13) }).text).toBe("Questions copied for the client");
  });
  it("in words a person would use", () => {
    const now = new Date(2026, 11, 27, 14, 0);
    const said = (d: Date) => timeAgo(d.toISOString(), now);
    expect(said(now)).toBe("just now");
    expect(said(new Date(2026, 11, 27, 13, 48))).toBe("12 min ago");
    expect(said(new Date(2026, 11, 27, 11, 59))).toBe("2 h ago");
    expect(said(new Date(2026, 11, 24, 9))).toBe("3 days ago");
    expect(timeAgo(new Date(2026, 0, 1, 23, 0).toISOString(), new Date(2026, 0, 2, 1, 0))).toBe("yesterday");
    expect(said(new Date(2026, 10, 2))).toBe("2 Nov 2026");
  });
});

describe("the same frame as inside a brief", () => {
  const noop = () => {};
  const html = renderToStaticMarkup(createElement(BriefsDashboard, { briefs: [replied(), { ...base, id: "b2", title: "Salon" }], currentId: "b2", onRename: noop, onDuplicate: noop, onDelete: noop }));
  it("a rail with All briefs marked and the open brief one click away", () => {
    expect(html).toMatch(/data-briefs-rail.*aria-current="page"[^>]*href="\/briefs"|data-briefs-rail.*href="\/briefs"[^>]*aria-current="page"/);
    expect(html).toMatch(/Open now.*href="\/\?brief=b2"/);
  });
  it("filter chips with their counts", () => {
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("All 2 Waiting on client 0 Updates to review 0 Agreed 1");
  });
  it("is there before the briefs are read, and shows no filters without briefs", () => {
    expect(renderToStaticMarkup(createElement(BriefsShell))).toContain("data-briefs-rail");
    expect(renderToStaticMarkup(createElement(BriefsDashboard, { briefs: [], onRename: noop, onDuplicate: noop, onDelete: noop }))).not.toContain("data-brief-filters");
  });
});
