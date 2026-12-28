import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ClientMessage } from "@/components/ClientMessage";
import { NotIncluded } from "@/components/ConfirmPage";
import { DecisionIcon } from "@/components/DecisionIcon";
import { SourceProvider } from "@/components/SourceHighlight";
import { buildBriefDoc, EMPTY_EDITS } from "@/lib/brief-doc";
import { buildLinkPayload, currentSnapshot, decodePayload, makePayload, type ConfirmItem } from "@/lib/confirmation";
import { meeraBrief } from "@/lib/demo-precomputed";
import { EXAMPLE_REQUEST } from "@/lib/example";
import { precomputedAnalysis } from "@/lib/example-precomputed";
import { EMPTY_REPLIES } from "@/lib/reply";

const bakery = precomputedAnalysis(EXAMPLE_REQUEST)!;
const meera = (await meeraBrief())!;
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replaceAll("&#x27;", "'");
const message = (inApp: boolean) => {
  const el = createElement(ClientMessage, { sentences: meera.analysis.sentences, items: meera.analysis.items });
  return renderToStaticMarkup(inApp ? createElement(SourceProvider, null, el) : el);
};

describe("the conversation as chat bubbles", () => {
  const html = message(true);
  const bubbles = html.split(/(?=<div data-bubble=)/).slice(1);

  it("the client on the left and you on the right, each with its source", () => {
    const side = (text: string) => bubbles.find((b) => plain(b).includes(text))!;
    expect(side("Only pickup for now")).toMatch(/data-bubble="client"[^>]*items-start[\s\S]*Client · SS1·L3/);
    expect(side("Which pages do you need?")).toMatch(/data-bubble="you"[^>]*items-end[\s\S]*You · SS1·L4/);
  });
  it("only the voice note has a waveform", () => {
    expect(bubbles.filter((b) => b.includes("data-waveform")).map((b) => plain(b).slice(0, 20))).toEqual([expect.stringContaining("Voice note")]);
  });
  it("a line that corrected an earlier one says which", () => {
    const later = bubbles.find((b) => plain(b).includes("let's start with COD"))!;
    expect(later).toMatch(/data-replaces[^>]*>replaces V1</);
    expect(html.match(/data-replaces/g)).toHaveLength(1);
  });
  it("every word and every highlight of the list is there, and your lines have none", () => {
    for (const s of meera.analysis.sentences) expect(plain(html)).toContain(s.text.slice(0, 12));
    expect((html.match(/data-span-item/g) ?? []).length).toBe((message(false).match(/data-span-item/g) ?? []).length);
    for (const b of bubbles.filter((x) => x.startsWith('<div data-bubble="you"'))) expect(b).not.toContain("data-span-item");
  });
  it("a plain message keeps S1, S2 beside each sentence", () => {
    const one = renderToStaticMarkup(createElement(SourceProvider, null, createElement(ClientMessage, { sentences: bakery.sentences, items: bakery.items })));
    for (const s of bakery.sentences) expect(one).toContain(`>${s.id}</span>`);
    expect(one.match(/data-bubble/g)).toHaveLength(1);
  });
  it("the landing page's walkthrough stays a list", () => expect(message(false)).not.toContain("data-bubble"));
});

describe("“Not included in this agreement”", () => {
  const snap = currentSnapshot({ title: meera.title, analysis: meera.analysis, doc: buildBriefDoc(meera.analysis, EMPTY_EDITS), edits: EMPTY_EDITS, replies: EMPTY_REPLIES });

  it("what the client put off travels with the link, in their words, and leaves the version id alone", async () => {
    expect(snap.later).toEqual([{ label: expect.stringMatching(/online payments/i), quote: "online payments later" }]);
    const { payload, fragment } = await buildLinkPayload(meera.title, snap.items, "Asha", 0, { later: snap.later });
    expect(payload.h).toBe(snap.version);
    expect(payload.h).toBe(makePayload(meera.title, snap.items).h);
    expect((await decodePayload(fragment))!.later).toEqual(snap.later);
  });
  it("a link made before this still opens, and a damaged list doesn't", async () => {
    const { fragment } = await buildLinkPayload(meera.title, snap.items);
    expect((await decodePayload(fragment))!.later).toBeUndefined();
    const bad = await buildLinkPayload(meera.title, snap.items, undefined, 0, { later: [{ label: 3 }] as never });
    expect(await decodePayload(bad.fragment)).toBeNull();
  });
  it("ruled out: to mark like any other point. For later: to read. Neither: no block", () => {
    const out = [{ id: "X1", label: "Online payments", status: "OutOfScope", quote: "We don't want online payments" }] as ConfirmItem[];
    const html = renderToStaticMarkup(createElement(NotIncluded, { out, later: [{ label: "Blog", quote: "Maybe a blog later" }], marks: {}, sender: "Asha", onMark: () => {} }));
    expect(plain(html)).toMatch(/Not included in this agreement.*Online payments.*You said: “We don't want online payments”.*Correct.*For later.*Blog.*You said: “Maybe a blog later”/);
    expect(html.match(/>Correct</g) ?? html.match(/ Correct</g)).toHaveLength(1);
    expect(renderToStaticMarkup(createElement(NotIncluded, { out: [], later: [], marks: {}, sender: "Asha", onMark: () => {} }))).toBe("");
  });
});

it("each decision has one icon, and it is decoration only", () => {
  const icon = (decision: "budget" | "pages" | "other") => renderToStaticMarkup(createElement(DecisionIcon, { decision }));
  expect(new Set([icon("budget"), icon("pages"), icon("other")]).size).toBe(3);
  expect(icon("budget")).toContain('aria-hidden="true"');
});
