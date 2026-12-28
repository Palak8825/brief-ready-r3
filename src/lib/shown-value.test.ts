import { describe, expect, it } from "vitest";
import { rowValueShown } from "./brief-document";
import { lowerFirst, shownValue } from "./shown-value";

describe("how a value reads", () => {
  it("a name keeps its capital inside a sentence", () => {
    expect(["WhatsApp for every order", "Google Pay", "UPI and cards", "Cash at the counter"].map(lowerFirst)).toEqual(["WhatsApp for every order", "Google Pay", "UPI and cards", "cash at the counter"]);
  });

  it("“WhatsApp me for every order” is order handling by WhatsApp, and pickup starts with a capital", () => {
    expect(shownValue("Order handling", "whatsapp me for every order")).toBe("WhatsApp for every order");
    expect(shownValue("Order handling", "Email us")).toBe("Email");
    expect(shownValue("Order handling", "On an admin page")).toBe("On an admin page");
    expect(shownValue("Fulfilment", "pickup, delivery")).toBe("Pickup, delivery");
    // Anything else is left as the client said it.
    expect(shownValue("Visual style", "modern")).toBe("modern");
  });

  it("the label isn't said twice: “Budget: budget 25k”", () => {
    expect(["budget 25k", "Budget is 25k", "budget around 25k", "25k", "Budget"].map((v) => shownValue("Budget", v))).toEqual(["25k", "25k", "around 25k", "25k", "Budget"]);
    expect(shownValue("Payment", "Payment at the salon")).toBe("At the salon");
  });

  it("a value you typed yourself is never reworded", () => {
    const row = { name: "Order handling", value: "whatsapp me" };
    expect(rowValueShown({ ...row, status: "Set by you" })).toBe("whatsapp me");
    expect(rowValueShown({ ...row, status: "Settled" })).toBe("WhatsApp");
    expect(rowValueShown({ ...row, value: null, status: "Missing" })).toBeNull();
  });
});
