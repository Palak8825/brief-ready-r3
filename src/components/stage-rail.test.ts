import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppHeader } from "@/components/AppHeader";
import { StageRail, stagesOf, type StageStatus } from "@/components/StageRail";

const noop = () => {};
const at = (s: Partial<StageStatus> = {}): StageStatus => ({ unclear: 0, questions: 0, sent: false, ready: false, replies: 0, pending: 0, agreed: false, suggestions: 0, ...s });

describe("the stage rail (1024 px and wider)", () => {
  const row = (s: Partial<StageStatus>) => stagesOf(at(s)).map((x) => `${x.label}${x.done ? " ✓" : ""}${x.count ? ` ${x.count}` : ""}`).join(" | ");

  it.each([
    ["a new brief", { unclear: 3, questions: 5 }, "Review 3 | Send 5 | Client reply | Brief"],
    ["questions sent", { unclear: 3, questions: 5, sent: true }, "Review ✓ | Send ✓ | Client reply | Brief"],
    ["a reply with one update waiting", { sent: true, replies: 1, pending: 1 }, "Review ✓ | Send ✓ | Client reply 1 | Brief"],
    ["everything agreed", { sent: true, ready: true, replies: 1, agreed: true }, "Review ✓ | Send ✓ | Client reply ✓ | Brief ✓"],
  ])("%s", (_, status, expected) => expect(row(status)).toBe(expected));

  const props = { onView: noop, onSend: noop, onNewBrief: noop, onAsk: noop, ask: "closed" as const, onHistory: noop };
  const rail = (status: Partial<StageStatus>, view: "review" | "suggestions" = "review") => renderToStaticMarkup(createElement(StageRail, { ...props, view, status: at(status), briefCount: 3 }));

  it("no stage is ever disabled, and a finished one says so to a screen reader", () => {
    expect(rail({ sent: true })).not.toContain("disabled");
    expect(rail({ sent: true })).toContain("· done");
  });

  it("two groups: this brief, then the workspace, each item once", () => {
    const text = rail({ suggestions: 7 }).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    expect(text).toBe("This brief « 1 Review 2 Send 3 Client reply 4 Brief Tools Suggestions 7 Ask your brief Decision history Workspace All briefs 3 New brief Trust report For judges Settings &amp; backup");
  });

  it("one stage is the current one, and all briefs and a new one are under the stages", () => {
    expect(rail({}).match(/aria-current/g)).toHaveLength(1);
    expect(rail({})).toMatch(/aria-current="step" data-stage="review"/);
    expect(rail({}, "suggestions").match(/aria-current/g)).toHaveLength(1);
    expect(rail({})).toMatch(/<\/nav>.*href="\/briefs".*All briefs.*3.*New brief/);
  });
});

describe("the header", () => {
  const bar = (wide: boolean) => renderToStaticMarkup(createElement(AppHeader, { project: "Bakery", onRename: noop, onNewRequest: noop, wide, agreement: "Draft", action: "Go" }));

  it("wide: the name with Edit, the status, then the main action; the briefs are in the rail, on a phone in the header", () => {
    expect(bar(true)).toMatch(/Bakery.*Edit.*Draft.*data-main-action="true".*Go/);
    expect(bar(true)).not.toMatch(/My briefs|New request/);
    expect(bar(false)).toMatch(/My briefs.*New request.*data-main-action="true".*Go/);
  });
});
