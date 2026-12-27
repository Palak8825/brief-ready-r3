import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppHeader } from "@/components/AppHeader";
import { RailNextStep, StageRail, stagesOf, type StageStatus } from "@/components/StageRail";

const noop = () => {};
const at = (s: Partial<StageStatus> = {}): StageStatus => ({ questions: 0, sent: false, ready: false, replies: 0, pending: 0, agreed: false, suggestions: 0, ...s });

describe("the stage rail (1024 px and wider)", () => {
  const row = (s: Partial<StageStatus>) => stagesOf(at(s)).map((x) => `${x.label}${x.done ? " ✓" : ""}${x.count ? ` ${x.count}` : ""}`).join(" | ");

  it.each([
    ["a new brief", { questions: 5 }, "Review | Send 5 | Client reply | Brief"],
    ["questions sent", { questions: 5, sent: true }, "Review ✓ | Send ✓ | Client reply | Brief"],
    ["a reply with one update waiting", { sent: true, replies: 1, pending: 1 }, "Review ✓ | Send ✓ | Client reply 1 | Brief"],
    ["everything agreed", { sent: true, ready: true, replies: 1, agreed: true }, "Review ✓ | Send ✓ | Client reply ✓ | Brief ✓"],
  ])("%s", (_, status, expected) => expect(row(status)).toBe(expected));

  it("no stage is ever disabled, and a finished one says so to a screen reader", () => {
    const html = renderToStaticMarkup(createElement(StageRail, { view: "review", status: at({ sent: true }), onView: noop, onSend: noop, slotRef: () => {} }));
    expect(html).not.toContain("disabled");
    expect(html).toContain("· done");
  });

  it("the next step has a button only on the other tabs", () => {
    const next = (view: "reply" | "brief") => renderToStaticMarkup(createElement(RailNextStep, { step: "updates", view, onView: noop, onSend: noop }));
    expect(next("brief")).toContain("Review the updates</button>");
    expect(next("reply")).not.toContain("<button");
  });
});

describe("top bar", () => {
  const bar = (tabs: boolean) => renderToStaticMarkup(createElement(AppHeader, { project: "Bakery", view: "review", onView: noop, onNewRequest: noop, tabs, agreement: "Draft", onShare: tabs ? undefined : noop }));

  it("wide: the name, the agreement and Share, with no tabs; a phone keeps its tabs", () => {
    expect(bar(false)).toMatch(/Bakery.*Draft.*Share with client/);
    expect(bar(false)).not.toContain('aria-label="View"');
    expect(bar(true)).toContain('aria-label="View"');
  });
});
