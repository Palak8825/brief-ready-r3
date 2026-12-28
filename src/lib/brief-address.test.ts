import { describe, expect, it } from "vitest";
import { addressOf, forgetLast, lastBrief, readAddress, rememberLast } from "@/lib/brief-address";

const box = () => {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
};

describe("the open brief in the address", () => {
  it("names the brief and its stage; Review, the first stage, isn't spelled out", () => {
    expect(addressOf({ id: "a b", view: "review" })).toBe("/?brief=a%20b");
    expect(addressOf({ id: "a", view: "reply" })).toBe("/?brief=a&view=reply");
    expect(addressOf(null)).toBe("/");
  });
  it("reads back what it wrote; an unknown stage is Review, no brief is the landing page", () => {
    for (const at of [{ id: "a b&c", view: "brief" }, { id: "x", view: "suggestions" }] as const) expect(readAddress(new URLSearchParams(addressOf(at).slice(2)))).toEqual(at);
    expect(readAddress(new URLSearchParams("brief=a&view=admin"))).toEqual({ id: "a", view: "review" });
    expect(readAddress(new URLSearchParams("view=reply"))).toBeNull();
  });
  it("“Continue” leads to the brief opened last, at its stage, until dismissed or deleted; blocked storage offers nothing", () => {
    const storage = box();
    const briefs = [{ id: "a", title: "Bakery", updatedAt: "2026-12-28T05:00:00.000Z" }];
    expect(lastBrief(storage, [])).toBeNull();
    rememberLast(storage, { id: "a", view: "reply" });
    expect(lastBrief(storage, briefs)).toEqual({ title: "Bakery", href: "/?brief=a&view=reply" });
    expect(lastBrief(storage, [])).toBeNull();
    forgetLast(storage);
    expect(lastBrief(storage, briefs)).toBeNull();
    expect(lastBrief(null, briefs)).toBeNull();
  });
  it("briefs from before the last one was noted: “Continue” offers the one changed last, and dismissing it lasts", () => {
    const storage = box();
    const old = [
      { id: "a", title: "Bakery", updatedAt: "2026-12-27T05:00:00.000Z" },
      { id: "b", title: "Salon", updatedAt: "2026-12-28T05:00:00.000Z" },
      { id: "c", title: "Clinic", updatedAt: "2026-12-27T09:00:00.000Z" },
    ];
    expect(lastBrief(storage, old)).toEqual({ title: "Salon", href: "/?brief=b" });
    forgetLast(storage);
    expect(lastBrief(storage, old)).toBeNull();
  });
});
