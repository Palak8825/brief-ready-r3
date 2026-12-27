import { expect } from "@playwright/test";
import { fits, REQUEST, scriptAi, tab, test } from "./fixtures";

test("paste → review → questions → sign-off link → the client replies → accept → export", async ({ page, browser, calls, baseURL }) => {
  await page.goto("/?notour");
  await page.locator("#request").fill(REQUEST);
  await page.getByRole("button", { name: /^Analyze/ }).click();
  await expect(page.locator("[data-readiness]")).toContainText("Not ready to quote");
  expect(calls).toEqual(["/api/analyze"]);
  await expect(page.locator('[data-tone="confirmed"]').first()).toBeVisible();
  await expect(page.locator("[data-next-step]")).toContainText("questions ready");
  expect(await fits(page)).toBe(true);

  // The link, made by the freelancer.
  await tab(page, /^Brief/).click();
  await page.getByRole("button", { name: "Share for confirmation" }).click();
  await page.locator("#confirm-from").fill("Asha · freelance designer");
  await page.getByRole("button", { name: "Make the link" }).click();
  const link = await page.locator("#confirm-link").inputValue();
  expect(link).toContain("/confirm#");

  // Another person, another browser.
  const other = await browser.newContext({ ...test.info().project.use, baseURL });
  await scriptAi(other);
  const client = await other.newPage();
  const sent: string[] = [];
  client.on("request", (r) => sent.push(`${r.url()} ${r.postData() ?? ""}`));
  await client.goto(link);
  const payment = client.locator("[data-confirm-item]").filter({ has: client.locator("h2", { hasText: /^Payment$/ }) });
  await payment.getByRole("button", { name: /Change/ }).click();
  await payment.locator("textarea").fill("Cash or UPI at the counter");
  await client.getByRole("button", { name: /Mark the rest correct/ }).click();
  await client.locator("#client-name").fill("Riya Sharma");
  expect(await fits(client)).toBe(true);
  await client.getByRole("button", { name: /Send reply to/ }).click();
  await expect(client.getByText("Sent. Thank you.")).toBeVisible();
  // The brief travels in the link only: the server got the answers, never the client's request.
  expect(sent.some((r) => r.includes("order cakes online"))).toBe(false);
  await other.close();

  // It arrives by itself, and changes nothing until it is accepted.
  await expect(page.getByText(/Client replied/).first()).toBeVisible({ timeout: 40_000 });
  const row = page.locator('[data-doc-section="decisions"]').getByText(/UPI/).filter({ visible: true });
  await expect(row).toHaveCount(0);
  await tab(page, /^Client reply/).click();
  await page.getByRole("button", { name: /^(Accept|Use the reply)/ }).first().click();
  await tab(page, /^Brief/).click();
  await expect(row.first()).toBeVisible();
  await expect(page.locator('[data-agreement-record="screen"]')).toContainText("Confirmed by Riya Sharma");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /\.md/ }).click();
  const file = await (await download).createReadStream();
  let md = "";
  for await (const part of file) md += part;
  expect(md).toContain("Cash or UPI at the counter");
  expect(md).toContain("Confirmed by Riya Sharma");
  expect(calls).toEqual(["/api/analyze"]);
});

test("Conversation Builder: the mixed example, and the later message wins", async ({ page, calls }) => {
  await page.goto("/?notour");
  await page.locator("[data-mixed-example]").click();
  await expect(page.locator("[data-check-conversation]")).toContainText("SS3·L2");
  await expect(page.locator("[data-check-conversation]")).toContainText("V1");
  await page.locator("[data-analyze-conversation]").click();
  await expect(page.locator("[data-readiness]")).toBeVisible();
  // The voice note's request is struck through; COD is what the brief says.
  await expect(page.locator("[data-tone]", { hasText: "replaced by SS3·L2" }).first()).toBeVisible();
  await tab(page, /^Brief/).click();
  await expect(page.locator('[data-doc-section="decisions"]')).toContainText(/COD|cash on delivery/i);
  await expect(page.locator('[data-doc-section="decisions"]')).toContainText("SS3·L2");
  expect(await fits(page)).toBe(true);
  // A saved result: no AI was called.
  expect(calls).toEqual([]);
});

test("Project Checklists: a café logo, then another checklist without a new AI call", async ({ page, calls }) => {
  await page.goto("/?demo=cafe&notour");
  await expect(page.getByText("Checklist: Logo")).toBeVisible();
  await expect(page.getByText(/file formats do you need/).first()).toBeVisible();
  await expect(page.getByText("Which pages should the site have?")).toHaveCount(0);
  await page.getByLabel("Change the checklist").selectOption("website");
  await expect(page.getByText("Which pages should the site have?").first()).toBeVisible();
  await expect(page.getByText(/file formats do you need/)).toHaveCount(0);
  await tab(page, /^Suggestions/).click();
  await expect(page.locator("[data-suggestions-screen]")).toContainText("not from the client");
  expect(await fits(page)).toBe(true);
  expect(calls).toEqual([]);
});

test("a demo opened twice is one brief, and an accepted change ends in Agreed", async ({ page }) => {
  for (let i = 0; i < 2; i++) {
    await page.goto("/?demo=cafe&notour");
    await expect(page.locator("[data-readiness]")).toContainText(/2 of 12\s*decisions settled/);
  }
  await page.goto("/briefs");
  await expect(page.getByRole("heading", { name: /Logo for café/ })).toHaveCount(1);

  await page.goto("/?demo=confirmation&notour");
  await page.getByRole("button", { name: /Try a sample reply/ }).click();
  await page.getByRole("button", { name: /^Match/ }).click();
  await page.getByRole("button", { name: /^(Accept|Use the reply)/ }).first().click();
  await expect(page.locator("[data-undo]")).toBeVisible();
  await tab(page, /^Brief/).click();
  await expect(page.locator('[data-agreement-record="screen"]')).toContainText("Agreed (1 change accepted)");
  // Agreed first, then what is open; getting the PDF is the main action, sharing again the second.
  await expect(page.locator("[data-agreement]")).toHaveText("Client agreed");
  await expect(page.locator("[data-readiness]")).toContainText("still open");
  await expect(page.locator("[data-main-action] button")).toHaveText("Download PDF");
  await expect(page.getByRole("button", { name: "Share for confirmation" })).toHaveCount(1);
});

test("a refresh keeps the tab and the brief; Back leaves nothing broken", async ({ page }) => {
  await page.goto("/?example&notour");
  await expect(page.locator("[data-readiness]")).toBeVisible();
  await tab(page, /^Brief/).click();
  await expect(page.locator("[data-print-brief]")).toBeVisible();
  await page.reload();
  await expect(page.locator("[data-print-brief]")).toBeVisible();
  await page.goto("/briefs");
  await expect(page.locator("[data-brief]")).toHaveCount(1);
  await page.goBack();
  await expect(page.locator("[data-print-brief]")).toBeVisible();
});

test("the stages: the current one is marked, the next one opens, and a refresh stays there", async ({ page }) => {
  const current = page.getByRole("navigation", { name: "Stages" }).locator('[aria-current="step"]');
  const action = page.locator("[data-main-action] button");
  const wide = page.viewportSize()!.width >= 1024;
  await page.goto("/?demo=bakery&notour");
  await expect(current).toHaveText(/Review/);
  await expect(page.locator("[data-stage-rail]")).toHaveCount(wide ? 1 : 0);
  await expect(page.locator("[data-stage-bar]")).toHaveCount(wide ? 0 : 1);
  await expect(action).toHaveText(/Send questions to client/);
  await expect(action).toBeInViewport({ ratio: 1 });

  // Send is part of Review: its questions come into view, below the bar at the top.
  await tab(page, /^Send/).click();
  await expect(page.locator("#client-questions")).toBeInViewport();
  await tab(page, /^Client reply/).click();
  await expect(current).toHaveText(/Client reply/);
  await expect(current).toBeInViewport({ ratio: 1 });
  // Before a reply the box and its Match button are the action: no second button for the same thing.
  await expect(page.locator("#reply")).toBeVisible();
  await expect(action).toHaveCount(0);
  await page.reload();
  await expect(current).toHaveText(/Client reply/);
  await expect(page.locator("#reply")).toBeVisible();

  // The Brief's own main button is in the same place, and there is only one.
  await tab(page, /^Brief/).click();
  await expect(action).toHaveText(/Share for confirmation/);
  await expect(page.getByRole("button", { name: "Share for confirmation" })).toHaveCount(1);
  expect(await fits(page)).toBe(true);
});

test("pages that don't exist, a brief that isn't here and a cut link each say so", async ({ page }) => {
  await page.goto("/nope");
  await expect(page.locator("[data-not-found]")).toContainText("This page doesn’t exist");
  await page.goto("/?brief=nope");
  await expect(page.locator("[data-brief-missing]")).toBeVisible();
  await page.goto("/confirm#1broken");
  await expect(page.locator("h1")).toContainText("incomplete");
});

test("the judges' page and the trust report open, and every live check passes", async ({ page }) => {
  await page.goto("/judges");
  const enter = page.locator("[data-judges-enter]");
  if (await enter.isVisible()) await enter.click();
  await page.locator('[data-judges-tab="proof"]').click();
  await page.locator("[data-run-checks]").click();
  await expect(page.locator("[data-check]").first()).toBeVisible();
  await expect(page.locator('[data-check="fail"]')).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await page.goto("/trust");
  await expect(page.locator("[data-measure]").first()).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test("the sign-off demo, for a first-time visitor: Client reply is open, and the tour only starts when asked", async ({ page: sized, browser, baseURL }) => {
  // No storage at all: the other tests start with the tour already seen.
  const context = await browser.newContext({ baseURL, viewport: sized.viewportSize() });
  const page = await context.newPage();
  const tour = page.locator(".driver-popover");
  const open = async () => {
    await expect(tab(page, /^Client reply/)).toHaveAttribute("aria-current", "step");
    await expect(page.getByRole("button", { name: "Try a sample reply" })).toBeInViewport({ ratio: 1 });
    await expect(tour).toHaveCount(0);
  };
  await page.goto("/?demo=confirmation");
  await open();
  // Long enough for a tour that starts by itself, and for the other tabs' code.
  await page.waitForTimeout(3500);
  await open();
  await page.reload();
  await open();
  await page.locator("[data-offer-tour]").click();
  await expect(tour).toBeVisible();
  await context.close();
});

test("a demo link opens where it says: the example and the logo on Review, the mixed one on its conversation", async ({ page }) => {
  for (const id of ["bakery", "cafe"]) {
    await page.goto(`/?demo=${id}`);
    await expect(tab(page, /^Review/)).toHaveAttribute("aria-current", "step");
    await expect(page.locator("[data-readiness]")).toBeVisible();
  }
  await page.goto("/?demo=mixed");
  await expect(page.getByRole("heading", { name: "Check the conversation" })).toBeInViewport();
});
