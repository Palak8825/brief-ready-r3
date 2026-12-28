import { beforeEach, describe, expect, it, vi } from "vitest";
import { agreedParts } from "./agreement";
import { EMPTY_CONFIRMATION, LINK_ID, linkFragment, parseConfirmationReply, splitFragment, decodePayload } from "./confirmation";
import { conversationText, buildConversation } from "./conversation";
import fixtures from "./demo-fixtures.json";
import { meeraBrief } from "./demo-precomputed";
import { confirmationDemo, confirmationDemoLink, JUDGE_CHAPTERS, keepSampleLinkId, MEERA, sampleAnswered, sampleClientReply, sampleLink } from "./judge-demo";
import { CHAPTER_KEY, chapterHref, chapterOf, keepChapter, keepTicks, keptChapter, keptTicks } from "./judge-story";
import { noteSampleAnswered } from "./sample-link";

/** The judges' story: Meera's one brief, from her conversation to her signed copy. */

const memory = () => {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
};

describe("Meera's brief", () => {
  it("is the same brief as “Check the conversation” → Analyze: her words, with V1 and SS labels", async () => {
    const meera = (await meeraBrief())!;
    const { text } = conversationText(buildConversation(fixtures.mixed.parts as Parameters<typeof buildConversation>[0]));
    expect(meera.request).toBe(text);
    expect(meera.title).toBe("Website for bakery");
    expect(meera.analysis.meta.precomputed).toBe(true);
    expect(meera.analysis.sentences.find((s) => s.text.includes("COD"))?.source).toBe("SS3·L2");
    expect(meera.analysis.sentences[0].source).toBe("V1");
  });

  it("her sample reply: one change, two answers, the rest correct", async () => {
    const meera = (await meeraBrief())!;
    const demo = confirmationDemo(meera.analysis, meera.title, MEERA);
    const lines = demo.replyText.split("\n");
    expect(lines[1]).toBe("From: Meera");
    expect(lines.filter((l) => l.startsWith("✎"))).toEqual([expect.stringMatching(/Launch date: "15 January please"$/)]);
    expect(lines.filter((l) => l.startsWith("?"))).toEqual([expect.stringMatching(/Order handling: "WhatsApp me for every order"$/), expect.stringMatching(/Budget: "Around 30k"$/)]);
    expect(lines.filter((l) => l.startsWith("✓"))).toHaveLength(demo.items.filter((i) => i.status !== "Missing").length - 1);
    // Read from the link kept with the brief, after a refresh: the same reply.
    expect(sampleClientReply({ h: demo.version, items: demo.refs }, MEERA)).toBe(demo.replyText);
    expect(parseConfirmationReply(demo.replyText)).toMatchObject({ version: demo.version, name: "Meera" });
  });

  it("Fulfilment stands for “Only pickup for now” alone, not her wish to order online", async () => {
    const meera = (await meeraBrief())!;
    const ref = confirmationDemo(meera.analysis, meera.title, MEERA).refs.find((r) => r.label === "Fulfilment")!;
    expect(ref.itemIds.map((id) => meera.analysis.items.find((i) => i.id === id)!.quote)).toEqual(["Only pickup for now"]);
  });

  it("her link carries this brief, under the id it was given", async () => {
    const meera = (await meeraBrief())!;
    const id = sampleLink().id;
    const fragment = linkFragment(await confirmationDemoLink(meera.analysis, "https://example.test", id, meera.title))!;
    expect(splitFragment(fragment).linkId).toBe(id);
    expect(await decodePayload(fragment)).toMatchObject({ title: "Website for bakery", h: confirmationDemo(meera.analysis, meera.title, MEERA).version });
  });
});

describe("the sample links", () => {
  beforeEach(() => vi.stubGlobal("localStorage", memory()));

  it("Meera's and the bakery example's are never the same one, so neither gets the other's reply", () => {
    const [bakery, story] = [sampleLink(), sampleLink(Date.now(), "story")];
    expect(story.id).toMatch(LINK_ID);
    expect(story.id).not.toBe(bakery.id);
    keepSampleLinkId("0123456789abcdef01234567", "story");
    expect(sampleLink().id).toBe(bakery.id);
  });

  it("a reply to either one is noticed; any other link's is not", () => {
    const story = sampleLink(Date.now(), "story").id;
    noteSampleAnswered("a-real-client");
    expect(sampleAnswered(story)).toBe(false);
    noteSampleAnswered(story);
    expect(sampleAnswered(story)).toBe(true);
  });
});

describe("the place in the story", () => {
  it("the address names a chapter, and only 1 to 4", () => {
    expect(chapterHref(2)).toBe("/judges#chapter-2");
    expect(["#chapter-1", "#chapter-3", "#chapter-5", "#chapter-0", "", "#chapter-", "#proof"].map(chapterOf)).toEqual([1, 3, null, null, null, null, null]);
  });

  it("the chapter and the ticks are kept; anything unreadable starts over", () => {
    const tab = memory();
    expect(keptChapter(tab)).toBeNull();
    keepChapter(3, tab);
    keepTicks(["mixed:0"], tab);
    expect([keptChapter(tab), keptTicks(tab)]).toEqual([3, ["mixed:0"]]);
    keepChapter(null, tab);
    expect(tab.getItem(CHAPTER_KEY)).toBeNull();
    tab.setItem("briefready:judges-ticks", "{not json");
    expect(keptTicks(tab)).toEqual([]);
    expect([keptChapter(null), keptTicks(null)]).toEqual([null, []]);
  });

  it("a chapter for each promise, then what comes after the agreement, with three things to look for in each", () => {
    expect(JUDGE_CHAPTERS.map((c) => c.title)).toEqual(["Conversation Builder", "Project Checklists", "Client Sign-off Link", "After the agreement"]);
    // Chapter 4 was never promised in Round 2, so it doesn't say it was.
    expect(JUDGE_CHAPTERS.map((c) => !!c.promise)).toEqual([true, true, true, false]);
    for (const c of JUDGE_CHAPTERS) expect([(c.promise ?? c.about)!.length > 0, c.lookFor.length]).toEqual([true, 3]);
  });
});

describe("“Agreed · name · date · n of n confirmed”", () => {
  const reply = { round: 1, version: "abc", receivedAt: "2027-01-02T06:00:00.000Z", confirmed: ["C1"], changes: [], total: 1, mismatch: false };
  it("names who agreed, when, and how much; without a name it says only what is known", () => {
    const state = (name?: string) => ({ ...EMPTY_CONFIRMATION, replies: [{ ...reply, ...(name && { name }) }] }) as unknown as Parameters<typeof agreedParts>[0];
    expect(agreedParts(state("Meera"))).toEqual(["Meera", "2 Jan 2027", "1 of 1 points agreed"]);
    expect([agreedParts(state()), agreedParts(undefined)]).toEqual([["2 Jan 2027", "1 of 1 points agreed"], ["by the client"]]);
  });
});
