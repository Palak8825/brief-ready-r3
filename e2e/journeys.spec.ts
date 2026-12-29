import { readFileSync } from "node:fs";
import { expect, type FrameLocator, type Page } from "@playwright/test";
import { fits, REQUEST, scriptAi, tab, test } from "./fixtures";
import { buildBrief } from "../src/lib/brief";
import { splitSentences } from "../src/lib/sentences";

test("paste → review → questions → sign-off link → the client replies → accept → export", async ({ page, browser, calls, baseURL }) => {
  await page.goto("/?notour");
  await page.locator("#request").fill(REQUEST);
  await page.getByRole("button", { name: /^Analyze/ }).click();
  await expect(page.locator("[data-readiness]")).toContainText("Not ready to quote");
  expect(calls).toEqual(["/api/analyze"]);
  await expect(page.locator('[data-tone="confirmed"]').first()).toBeVisible();
  await expect(page.locator("#client-questions")).toContainText(/\d of \d+ ticked/);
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
  // It opens at its top, wherever the conversation was scrolled to.
  await expect(page.locator("[data-readiness]")).toBeInViewport();
  // The voice note's request is struck through; COD is what the brief says.
  await expect(page.locator("[data-tone]", { hasText: "replaced by SS3·L2" }).first()).toBeVisible();
  await tab(page, /^Brief/).click();
  await expect(page.locator('[data-doc-section="decisions"]')).toContainText(/COD|cash on delivery/i);
  await expect(page.locator('[data-doc-section="decisions"]')).toContainText("SS3·L2");
  expect(await fits(page)).toBe(true);
  // A saved result: no AI was called.
  expect(calls).toEqual([]);
});

test("Check the conversation: with no line from the client, Analyze says why it waits", async ({ page }) => {
  await page.goto("/?demo=mixed&notour");
  const analyze = page.locator("[data-analyze-conversation]");
  await expect(analyze).toBeEnabled();
  const theirs = page.getByRole("button", { name: "Speaker: Client. Switch" });
  for (let left = await theirs.count(); left > 0; left--) await theirs.first().click();
  await expect(analyze).toBeDisabled();
  await expect(analyze).toHaveAccessibleDescription("Mark at least one line as Client to analyze it.");
  expect(await fits(page)).toBe(true);
  await page.getByRole("button", { name: "Speaker: You. Switch" }).first().click();
  await expect(analyze).toBeEnabled();
  await expect(page.locator("#needs-client")).toHaveCount(0);
});

test("nothing disappears without a word: a deleted message can come back, and a paste that is too long says it was cut", async ({ page }) => {
  await page.goto("/?demo=mixed&notour");
  const messages = page.getByRole("button", { name: /^Delete / });
  await expect(messages.first()).toBeVisible();
  const before = await messages.evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")));
  await messages.nth(1).click();
  await expect(messages).toHaveCount(before.length - 1);
  await page.locator("[data-undo]").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("[data-undo]")).toHaveCount(0);
  expect(await messages.evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")))).toEqual(before);
  expect(await fits(page)).toBe(true);

  await page.goto("/?notour");
  const box = page.locator("#request");
  const paste = (text: string) =>
    box.evaluate((el, words) => {
      const data = new DataTransfer();
      data.setData("text/plain", words);
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, text);
  await expect(page.getByRole("button", { name: /^Analyze/ })).toBeVisible();
  await paste("bakery website ".repeat(300));
  await expect(page.locator("[data-cut]")).toContainText("longer than 4,000 characters");
  await expect(box).toHaveValue(/ (?:bakery|website)$/);
  expect(await fits(page)).toBe(true);
  await box.fill("");
  await expect(page.locator("[data-cut]")).toHaveCount(0);
  // Not pasted: dropped, dictated or filled in by a tool. The same line, and never a silent cut.
  await box.fill("salon website ".repeat(400));
  await expect(page.locator("[data-cut]")).toContainText("the end was cut off");
  expect((await box.inputValue()).length).toBeLessThanOrEqual(4000);
  await expect(box).toHaveValue(/ (?:salon|website)$/);
});

test("one example per checklist: a mobile app and a logo open from the landing page, with no AI call", async ({ page, calls }) => {
  for (const [name, checklist, question] of [
    ["Try the mobile app example", "Mobile app", /admin panel/],
    ["Try the logo example", "Logo", /Which versions do you need/],
  ] as const) {
    await page.goto("/?new&notour");
    await page.getByRole("button", { name }).click();
    await expect(page.getByText(`Checklist: ${checklist}`)).toBeVisible();
    await expect(page.getByText(question).first()).toBeVisible();
    expect(await fits(page)).toBe(true);
  }
  await page.goto("/judges#chapter-2");
  await expect(page.locator("[data-type-examples]").getByRole("link")).toHaveText(["Website", "Mobile app", "Logo"]);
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
  await expect(page.locator("[data-agreement]")).toHaveText(/^Agreed · .*\d{4} · \d+ of \d+ points agreed/);
  await expect(page.locator("[data-readiness]")).toContainText("still open");
  await expect(page.locator("[data-main-action] button")).toHaveText("Download PDF");
  await expect(page.getByRole("button", { name: "Share for confirmation" })).toHaveCount(1);

  // My briefs: the same frame, and each filter shows its own briefs.
  await page.goto("/briefs");
  await expect(page.locator("[data-brief]")).toHaveCount(2);
  await expect(page.locator("[data-briefs-rail]")).toBeVisible({ visible: page.viewportSize()!.width >= 1024 });
  await page.locator('[data-filter="agreed"]').click();
  await expect(page.locator("[data-brief]")).toHaveCount(1);
  await expect(page.locator("[data-brief]")).toContainText("Client replied");
  await page.locator('[data-filter="review"]').click();
  await expect(page.locator("[data-empty]")).toContainText("No updates to review.");
  await page.getByRole("button", { name: "Show all briefs" }).click();
  await expect(page.locator("[data-brief]")).toHaveCount(2);
  expect(await fits(page)).toBe(true);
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

test("the address keeps your place: refresh, Back and Forward, and “Continue” on the landing page", async ({ page }) => {
  const at = (name: RegExp) => expect(tab(page, name)).toHaveAttribute("aria-current", "step");
  await page.goto("/?demo=cafe&notour");
  await expect(page.locator("[data-readiness]")).toBeVisible();
  await expect(page).toHaveURL(/\/\?brief=[^&]+$/);
  await tab(page, /^Client reply/).click();
  await expect(page).toHaveURL(/\/\?brief=[^&]+&view=reply$/);
  await page.reload();
  await at(/^Client reply/);
  await expect(page.locator("#reply")).toBeVisible();
  await expect(page).toHaveTitle(/Logo for café/);

  // Each stage is a step for Back and Forward.
  await tab(page, /^Brief/).click();
  await expect(page.locator("[data-print-brief]")).toBeVisible();
  await page.goBack();
  await at(/^Client reply/);
  await page.goForward();
  await expect(page.locator("[data-print-brief]")).toBeVisible();

  // "/" is always the landing page, with one line that leads back to the same place.
  await page.goto("/");
  await expect(page.locator("#hero-heading")).toBeVisible();
  const line = page.locator("[data-continue]");
  await expect(line).toContainText(/Continue: Logo for café/);
  await expect(line).toContainText("My briefs (1)");
  expect(await fits(page)).toBe(true);
  await line.getByRole("link", { name: /Continue/ }).click();
  await expect(page.locator("[data-print-brief]")).toBeVisible();
  await expect(page).toHaveURL(/&view=brief$/);

  // Back is the landing page again; New brief is a step of its own. Dismissed, the line is gone.
  await page.goBack();
  await expect(page.locator("#hero-heading")).toBeVisible();
  await page.goForward();
  await expect(page.locator("[data-print-brief]")).toBeVisible();
  await page.goBack();
  await line.getByRole("button", { name: "Dismiss" }).click();
  await expect(line).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#request")).toBeEnabled();
  await expect(line).toHaveCount(0);

  // "Try your own" on an example starts afresh; what is typed there survives a refresh, and Back is the example.
  await page.goto("/?example&notour");
  await page.getByRole("link", { name: /Try your own/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.locator("#request").fill(REQUEST);
  await page.reload();
  await expect(page.locator("#request")).toHaveValue(REQUEST);
  await page.goBack();
  await expect(page.locator("[data-readiness]")).toBeVisible();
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

test("every item in the rail opens what it names", async ({ page }) => {
  test.skip(page.viewportSize()!.width < 1024, "the rail is for wide screens; phones keep the stage bar and the floating button");
  const rail = page.locator("[data-stage-rail]");
  const item = (name: string | RegExp) => rail.getByRole("button", { name }).or(rail.getByRole("link", { name }));
  await page.goto("/?demo=confirmation&notour");
  for (const [name, seen] of [
    [/^Review/, "[data-readiness]"],
    [/^Send/, "#client-questions"],
    [/^Client reply/, "#reply"],
    [/^Brief/, "[data-print-brief]"],
  ] as const) {
    await item(name).click();
    await expect(page.locator(seen).first()).toBeInViewport();
  }
  await item(/^Suggestions/).click();
  await expect(item(/^Suggestions/)).toHaveAttribute("aria-current", "step");
  await expect(page.locator("[data-print-brief]")).toHaveCount(0);

  // The panel opens from the rail, and closing it leads back there.
  await expect(page.locator("[data-ask-open]")).toHaveCount(1);
  await item("Ask your brief").click();
  await expect(page.getByRole("heading", { name: "Ask your brief" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Ask your brief" })).toHaveCount(0);
  await expect(item("Ask your brief")).toBeFocused();

  await item("Decision history").click();
  await expect(page.locator("[data-decision-history]")).toHaveAttribute("open", "");
  await expect(page.locator("[data-decision-history] summary")).toBeInViewport();

  // Settings: the name is kept, and the backup is the one from My briefs.
  await item("Settings & backup").click();
  const settings = page.locator("[data-settings]");
  await settings.getByLabel("Your name").fill("Asha");
  await settings.getByRole("button", { name: "Save", exact: true }).click();
  await expect(settings.getByRole("button", { name: "Saved" })).toBeVisible();
  const file = page.waitForEvent("download");
  await settings.getByRole("button", { name: "Export all (.json)" }).click();
  const backup = await (await file).path();
  await page.keyboard.press("Escape");
  await expect(settings).toHaveCount(0);
  await expect(page.locator("[data-prepared-by]")).toContainText("Asha");

  for (const [name, seen] of [
    ["Trust report", "[data-measure]"],
    ["For judges", "h1"],
  ] as const) {
    await item(name).click();
    await expect(page).toHaveURL(name === "For judges" ? /\/judges$/ : /\/trust$/);
    await expect(page.locator(seen).first()).toBeVisible();
    await page.goBack();
    await expect(rail).toBeVisible();
  }
  await item(/^All briefs/).click();
  await expect(page.locator("[data-brief]")).toHaveCount(1);

  // The same workspace links there. Delete all, then the backup brings the brief back.
  const workspace = page.locator("[data-briefs-rail]");
  await workspace.getByRole("button", { name: "Settings & backup" }).click();
  await settings.getByRole("button", { name: "Delete all" }).click();
  await settings.getByRole("button", { name: "Delete your 1 brief" }).click();
  await settings.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: readFileSync(backup) });
  await expect(settings.locator("[data-import-note]")).toContainText("1 added");
  await settings.getByRole("button", { name: "See your briefs" }).click();
  await expect(page.locator("[data-brief]")).toHaveCount(1);
  await workspace.getByRole("link", { name: "New brief" }).click();
  await expect(page.locator("#request, textarea").first()).toBeVisible();
});

test("the judges' story: one brief, from the voice note to the signed copy", async ({ page, context, calls }) => {
  test.slow();
  const split = page.viewportSize()!.width >= 1100;
  const chapter = (n: number) => page.locator(`[data-chapter="${n}"]`);

  // Chapter 1: her conversation, read and analysed.
  await page.goto("/judges");
  await page.locator("[data-judges-enter]").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Meera’s bakery, from voice note to signed brief");
  await expect(chapter(1)).toContainText("Combine Hinglish or English voice notes");
  await expect(page.locator('[data-chapter-link="1"]')).toHaveAttribute("aria-current", "step");
  await chapter(1).getByRole("checkbox").first().check();
  expect(await fits(page)).toBe(true);
  await chapter(1).getByRole("link", { name: "Open Meera’s conversation" }).click();
  await expect(page.locator("[data-check-conversation]")).toContainText("SS3·L2");
  await page.locator("[data-analyze-conversation]").click();
  await expect(page.locator("[data-tone]", { hasText: "replaced by SS3·L2" }).first()).toBeVisible();

  // The way back is on the page, to the same chapter with the same ticks.
  await page.locator("[data-story-back]").click();
  await expect(page).toHaveURL(/\/judges#chapter-1$/);
  await expect(chapter(1).getByRole("checkbox").first()).toBeChecked();
  await chapter(1).locator("[data-next-chapter]").click();

  // Chapter 2: the same brief, its checklist and its suggestions.
  await expect(page).toHaveURL(/#chapter-2$/);
  await expect(chapter(2)).toContainText("detects whether the request is for a website");
  await expect(chapter(2).getByRole("link", { name: /Compare with a café logo/ })).toHaveAttribute("href", "/?demo=cafe");
  expect(await fits(page)).toBe(true);
  await chapter(2).getByRole("link", { name: "Open Meera’s brief" }).click();
  await expect(page.getByText("Checklist: Website").first()).toBeVisible();
  await expect(page.getByText("Business: Bakery").first()).toBeVisible();
  await expect(page.locator("#client-questions")).toContainText("What budget range");
  await expect(page.locator("#client-questions")).not.toContainText("Which pages");
  await expect(page.locator("[data-tone]", { hasText: "replaced by SS3·L2" }).first()).toBeVisible();
  await tab(page, /^Suggestions/).click();
  await expect(page.locator("[data-suggestions-screen]")).toContainText("not from the client");
  // One brief so far: the story never makes a second one.
  await page.goto("/briefs");
  await expect(page.locator("[data-brief]")).toHaveCount(1);

  // Chapter 3, straight from its address: Back returns to the chapter before.
  await page.goto("/judges#chapter-2");
  await page.locator("[data-next-chapter]").click();
  await expect(chapter(3)).toContainText("The client opens a link");
  await page.goBack();
  await expect(chapter(2)).toBeVisible();
  await page.goForward();
  await expect(chapter(3)).toBeInViewport();
  expect(await fits(page)).toBe(true);

  const signs = async (client: Page | FrameLocator) => {
    const launch = client.locator("[data-confirm-item]").filter({ has: client.locator("h2", { hasText: /^Launch date$/ }) });
    await launch.getByRole("button", { name: /Change/ }).click();
    await launch.locator("textarea").fill("15 January please");
    await client.getByRole("button", { name: /Mark the rest correct/ }).click();
    await client.locator("#client-name").fill("Meera Joshi");
    await client.getByRole("button", { name: /Send reply/ }).click();
    await expect(client.getByText("Sent. Thank you.")).toBeVisible();
  };
  const accepts = async (brief: Page | FrameLocator) => {
    const stage = brief.getByRole("navigation", { name: "Stages" }).getByRole("button", { name: /^Brief/ });
    await expect(brief.getByRole("button", { name: "Use the reply" })).toBeVisible({ timeout: 8_000 });
    await brief.getByRole("button", { name: "Use the reply" }).click();
    await stage.click();
    await expect(brief.locator("[data-agreement]")).toHaveText(/^Agreed · Meera Joshi · \d{1,2} \w{3} \d{4} · \d+ of \d+ points agreed(, \d+ changed)?$/);
    await expect(brief.locator("[data-prepared-by]")).toHaveText("Prepared by Asha · freelance designer");
    await expect(brief.locator('[data-agreement-record="screen"]')).toContainText("Confirmed by Meera Joshi");
    await expect(brief.locator('[data-doc-section="decisions"]')).toContainText("15 January please");
    await expect(brief.locator("[data-main-action] button")).toHaveText("Download PDF");
  };

  // A name typed on another brief: this one was still shared by Asha, as Meera's page says.
  await page.evaluate(() => localStorage.setItem("briefready:my-name", "Someone Else"));

  if (split) {
    const client = page.frameLocator('iframe[title="The client’s page"]');
    const brief = page.frameLocator('iframe[title="The freelancer’s brief"]');
    await signs(client);
    await accepts(brief);
    // The frame is small: no button floats over the brief.
    await expect(brief.locator("[data-ask-open]")).toHaveCount(0);
    await page.getByRole("button", { name: "Start again" }).click();
    await expect(brief.locator("[data-confirmation-reply]")).toHaveCount(0);
    await expect(client.getByRole("button", { name: /Mark/ }).first()).toBeVisible();
  } else {
    // No room for two pages: each side by itself.
    await expect(page.locator("iframe")).toHaveCount(0);
    const [client] = await Promise.all([context.waitForEvent("page"), page.getByRole("link", { name: /Open as the client/ }).click()]);
    await signs(client);
    await client.close();
    await page.getByRole("link", { name: "Open the freelancer’s side" }).click();
    await accepts(page);
    expect(await fits(page)).toBe(true);
  }
  expect(calls).toEqual([]);
});

test("the judges' story: Meera's sample reply, and the old addresses still work", async ({ page, calls }) => {
  await page.goto("/?demo=signoff&notour");
  await page.getByRole("button", { name: "Try a sample reply" }).click();
  await expect(page.locator("#reply")).toHaveValue(/Launch date: "15 January please"[\s\S]*Budget: "Around 30k"/);
  await page.getByRole("button", { name: /^Match/ }).click();
  // The one-time hint at the first answer.
  await page.getByRole("button", { name: "Got it" }).click();
  await page.getByRole("button", { name: /Accept all clear \(2\)/ }).click();
  await page.getByRole("button", { name: "Use the reply" }).click();
  await tab(page, /^Brief/).click();
  await expect(page.locator("[data-agreement]")).toHaveText(/^Agreed · Meera · /);
  await expect(page.locator("[data-print-brief] [data-readiness]")).toHaveText("Ready to quote");
  expect(calls).toEqual([]);

  await page.goto("/judges/both");
  await expect(page).toHaveURL(/\/judges#chapter-3$/);
  // The page moved there by itself: no box around the heading. Links and buttons keep theirs.
  await expect(page.locator("#chapter-heading")).toHaveCSS("outline-style", "none");
  await expect(page.locator('[data-chapter="3"]')).toBeVisible();
});

test("after the agreement: a new message becomes change requests, approved on the client's link", async ({ page, context, calls }) => {
  // Meera agrees, as in chapter 3.
  await page.goto("/?demo=signoff&notour");
  await page.getByRole("button", { name: "Try a sample reply" }).click();
  await page.getByRole("button", { name: /^Match/ }).click();
  await page.getByRole("button", { name: "Got it" }).click();
  await page.getByRole("button", { name: /Accept all clear \(2\)/ }).click();
  await page.getByRole("button", { name: "Use the reply" }).click();
  await expect(page.getByRole("heading", { name: "New message from the client (after agreement)" })).toBeVisible();

  await page.locator("#reply").fill("Also add online payments na, and can we do it by 10 Jan?");
  await page.getByRole("button", { name: /^Match/ }).click();
  const card = (n: number) => page.locator(`[data-change="${n}"]`);
  await expect(card(1)).toContainText("Was put off for later");
  await expect(card(1).locator("[data-signed]")).toContainText(/Outside what Meera agreed on .*online payments later/);
  await expect(card(2)).toContainText("Change to something agreed");
  await expect(card(2).locator("[data-signed]")).toContainText("15 January");
  // No fee, no days: nothing is suggested.
  for (const n of [1, 2]) for (const box of ["fee", "days", "note"]) await expect(card(n).locator(`[data-change-${box}]`)).toHaveValue("");
  await expect(page.getByRole("button", { name: /Accept all clear/ })).toHaveCount(0);

  await card(1).locator("[data-change-fee]").fill("4k");
  await card(1).getByRole("button", { name: /Send for approval/ }).click();
  await expect(card(1).getByRole("alert")).toContainText("whole number");
  await card(1).locator("[data-change-fee]").fill("4,000");
  await card(1).locator("[data-change-days]").fill("5");
  await card(1).getByRole("button", { name: /Send for approval/ }).click();
  await expect(card(1)).toContainText("Waiting for Meera");
  await card(2).locator("[data-change-fee]").fill("5000");
  await card(2).getByRole("button", { name: /Send for approval/ }).click();
  const message = page.locator("[data-change-message] textarea");
  await expect(message).toHaveValue(/₹4,000 · 5 days extra[\s\S]*Change the launch date to 10 Jan 2027: ₹5,000[\s\S]*\/confirm#/);
  expect(await fits(page)).toBe(true);
  await tab(page, /^Brief/).click();
  await expect(page.locator("[data-change-tally]")).toHaveText(/2 changes · 0 approved\s*2 waiting for the client/);

  // Her side: one link, both changes, the agreed brief to read under them.
  await tab(page, /^Client reply/).click();
  const [client] = await Promise.all([context.waitForEvent("page"), page.locator("[data-open-change]").click()]);
  const change = (id: string) => client.locator(`[data-confirm-change="${id}"]`);
  await expect(change("K1")).toContainText(/Before, you said: .*online payments later/);
  await expect(change("K1").locator("[data-change-terms]")).toContainText("₹4,000");
  // Your own numbering stays with you.
  await expect(change("K1").getByRole("heading")).not.toContainText(/Change \d/);
  await expect(change("K2").locator("[data-change-terms]")).toContainText("Not stated");
  await expect(client.locator("[data-agreed-brief]")).toContainText("15 January");
  await change("K1").getByRole("button", { name: "Approve" }).click();
  await client.locator("#client-name").fill("Meera");
  await client.getByRole("button", { name: /Send my answer/ }).click();
  await expect(client.locator("[data-send-error]")).toContainText("Launch date");
  await change("K2").getByRole("button", { name: "Approve" }).click();
  expect(await fits(client)).toBe(true);
  await client.getByRole("button", { name: /Send my answer/ }).click();
  await expect(client.getByText("Sent. Thank you.")).toBeVisible();
  await client.close();

  await expect(page.locator("[data-change-news]")).toContainText("Meera approved 2 changes", { timeout: 40_000 });
  await tab(page, /^Brief/).click();
  await expect(page.locator("[data-change-tally]")).toHaveText("Since agreement: 2 changes · 2 approved · +₹9,000 · +5 days");
  await expect(page.locator("[data-changes-table]")).toContainText(/Online payments[\s\S]*Approved by Meera/);
  await expect(page.locator('[data-decision="launch_date"]')).toContainText("10 Jan 2027");
  // Agreed on both sides: the record isn't "edited after".
  await expect(page.locator("[data-agreement]")).toHaveText(/^Agreed · Meera · .* points agreed/);
  await expect(page.locator('[data-agreement-record="screen"]')).not.toContainText("Edited after");
  await page.locator("[data-decision-history] summary").click();
  await expect(page.locator("[data-decision-history]")).toContainText("Change approved by Meera · ₹4,000 · +5 days");
  expect(await fits(page)).toBe(true);
  await page.reload();
  await expect(page.locator("[data-change-tally]")).toContainText("2 approved");
  expect(calls).toEqual([]);
});

test("after the agreement: without charge, not doing it, new terms, and a line the AI missed", async ({ page, context }) => {
  await page.goto("/?demo=changes&notour");
  await page.getByRole("button", { name: "Try a sample reply" }).click();
  await page.getByRole("button", { name: /^Match/ }).click();
  const card = (n: number) => page.locator(`[data-change="${n}"]`);
  // Not doing it, then back again: nothing in the brief moved.
  await card(1).getByRole("button", { name: /Not doing this/ }).click();
  await expect(card(1)).toHaveAttribute("data-change-state", "declined");
  await card(1).getByRole("button", { name: /Bring back/ }).click();
  // Sent, then taken back with what was typed.
  await card(1).locator("[data-change-fee]").fill("4000");
  await card(1).getByRole("button", { name: /Send for approval/ }).click();
  const old = await page.locator("[data-open-change]").getAttribute("href");
  await card(1).getByRole("button", { name: /Change the terms/ }).click();
  await expect(card(1).locator("[data-change-fee]")).toHaveValue("4,000");
  await expect(page.locator("[data-change-message]")).toHaveCount(0);
  // The old link is off: nobody can approve the old fee.
  const client = await context.newPage();
  await client.goto(old!);
  await expect(client.locator('[data-link-closed="off"]')).toBeVisible();
  await client.close();
  // Without charge: in the brief at once, and Undo takes it back out.
  await card(2).getByRole("button", { name: /Accept without charge/ }).click();
  await expect(card(2)).toContainText("Accepted without charge");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(card(2).getByRole("button", { name: /Send for approval/ })).toBeVisible();
  await card(2).getByRole("button", { name: /Accept without charge/ }).click();

  // The AI places nothing: the line is still there to be made a request.
  await context.route("**/api/match-reply", (route) => {
    const { reply, firstSentence } = route.request().postDataJSON() as { reply: string; firstSentence: number };
    return route.fulfill({ json: { sentences: [{ id: `R${firstSentence}`, text: reply, start: 0, end: reply.length }], proposals: [], unanswered: [], unverified: [], meta: { model: "scripted", latencyMs: 1 } } });
  });
  await page.locator("#reply").fill("Hindi version bhi chahiye");
  await page.getByRole("button", { name: /^Match/ }).click();
  await page.locator("[data-unplaced]").getByRole("button", { name: /Make it a change request/ }).click();
  await expect(card(3)).toContainText("Change 3 · “Hindi version bhi chahiye”");
  await expect(card(3)).toContainText("New, not in the agreement");
  // An amount is never skipped: the same silent AI, and the line is there, one press from a request.
  const mention = page.locator("[data-mention]");
  await page.locator("#reply").fill("My budget is only 20k now");
  await page.getByRole("button", { name: /^Match/ }).click();
  await expect(mention).toContainText("“My budget is only 20k now” (R10) mentions an amount");
  await mention.getByRole("button", { name: /Make it a change request/ }).click();
  await expect(card(4)).toContainText("Change 4 · “My budget is only 20k now”");
  await expect(card(4)).toContainText("Around 30k");
  // The new amount is in her words: no fee to add.
  await expect(card(4).locator("[data-change-fee]")).toHaveCount(0);
  // A casual line takes one row, and one press.
  await page.locator("#reply").fill("Can you share the design by Friday?");
  await page.getByRole("button", { name: /^Match/ }).click();
  await expect(mention).toContainText("mentions a date");
  expect(await fits(page)).toBe(true);
  await mention.getByRole("button", { name: /Dismiss/ }).click();
  await expect(mention).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await tab(page, /^Brief/).click();
  await expect(page.locator("[data-change-tally]")).toHaveText("Since agreement: 1 change · 0 approved · 1 without charge");
  await expect(page.locator('[data-decision="launch_date"]')).toContainText("10 Jan 2027");
  await expect(page.locator("[data-agreement]")).toHaveText(/^Agreed · Meera · /);
});

test("chat bubbles, or the list: the same words and highlights, and the choice is kept", async ({ page }) => {
  await page.goto("/?demo=mixed&notour");
  await expect(page.locator('[data-check-conversation] [data-bubble="client"]').first()).toBeVisible();
  // Editing works in a bubble as it does in the list.
  await expect(page.locator('[data-message="V1"] textarea')).toBeEditable();
  expect(await fits(page)).toBe(true);
  await page.getByRole("button", { name: /Looks right/ }).click();
  const box = page.locator("[data-message-box]");
  await expect(box.locator("[data-replaces]").first()).toHaveText("replaces V1");
  const marked = await box.locator("[data-span-item]").count();
  const [client, you] = [box.locator('[data-bubble="client"] > div').first(), box.locator('[data-bubble="you"] > div').first()];
  expect((await you.boundingBox())!.x).toBeGreaterThan((await client.boundingBox())!.x);
  expect(await fits(page)).toBe(true);
  await page.getByRole("button", { name: "List view" }).click();
  await expect(box.locator("[data-bubble]")).toHaveCount(0);
  await expect(box.locator("[data-span-item]")).toHaveCount(marked);
  await page.reload();
  await expect(page.getByRole("button", { name: "Chat view" })).toBeVisible();
});

test("the client's page says what is not included, and what is for later", async ({ page }) => {
  await page.goto("/confirm#sample");
  const block = page.locator("[data-not-included]");
  await expect(block.getByRole("heading", { name: "Not included in this agreement" })).toBeVisible();
  await expect(block.locator("[data-later]")).toContainText("“Maybe a blog”");
  await block.getByRole("button", { name: "Correct" }).first().click();
  await expect(block.getByRole("button", { name: "Correct" }).first()).toHaveAttribute("aria-pressed", "true");
  expect(await fits(page)).toBe(true);
});

test("at a glance on Review, and the Agreed stamp lands once", async ({ page }) => {
  await page.goto("/?demo=changes&notour");
  await tab(page, /^Review/).click();
  const glance = page.locator("[data-glance]");
  await expect(glance.locator("[data-tile]")).toHaveCount(4);
  await expect(glance).toContainText("“15 January please”");
  await expect(glance.locator("[data-glance-line]")).toHaveText(/^6 of 11 settled/);
  // Compact at every width.
  expect((await glance.boundingBox())!.height).toBeLessThanOrEqual(180);
  expect(await fits(page)).toBe(true);
  await tab(page, /^Brief/).click();
  const stamp = page.locator("[data-stamp]");
  await expect(stamp).toHaveText(/^Agreed · Meera · .*\d{4} · \d+ of \d+ points agreed/);
  await expect(stamp).toHaveAttribute("data-stamp", "lands");
  expect(await fits(page)).toBe(true);
  await tab(page, /^Review/).click();
  await tab(page, /^Brief/).click();
  await expect(stamp).toHaveAttribute("data-stamp", "still");
});

test("the judges' chapter 4: the change opens on Meera's phone, and her approval arrives by itself", async ({ page, calls }) => {
  await page.goto("/judges#chapter-4");
  await expect(page.locator('[data-chapter="4"]')).not.toContainText("What we promised");
  if (page.viewportSize()!.width < 1100) {
    await expect(page.locator("iframe")).toHaveCount(0);
    await page.getByRole("link", { name: "Open the agreed brief" }).click();
    await expect(page.getByRole("heading", { name: "New message from the client (after agreement)" })).toBeVisible();
    expect(await fits(page)).toBe(true);
    return;
  }
  const brief = page.frameLocator('iframe[title="The freelancer’s brief"]');
  const phone = page.frameLocator('iframe[title="The client’s page"]');
  await expect(page.getByText("Nothing to approve yet")).toBeVisible();
  await brief.getByRole("button", { name: "Try a sample reply" }).click();
  await brief.getByRole("button", { name: /^Match/ }).click();
  await brief.locator('[data-change="1"] [data-change-fee]').fill("4000");
  await brief.locator('[data-change="1"]').getByRole("button", { name: /Send for approval/ }).click();
  await phone.locator('[data-confirm-change="K1"]').getByRole("button", { name: "Approve" }).click();
  await phone.locator("#client-name").fill("Meera");
  await phone.getByRole("button", { name: /Send my answer/ }).click();
  await expect(brief.locator('[data-change="1"]')).toContainText("Approved by Meera", { timeout: 15_000 });
  // The other request is still yours to answer.
  await expect(brief.locator('[data-change="2"]').getByRole("button", { name: /Send for approval/ })).toBeVisible();
  expect(calls).toEqual([]);
});

test("compact Review: the rail folds, an item opens beside the message, and Escape closes it", async ({ page }) => {
  test.skip(page.viewportSize()!.width < 1024, "phones keep the page in one column, with Selected in it");
  await page.goto("/?example&notour");
  const rail = page.locator("[data-stage-rail]");
  const width = async () => Math.round((await rail.boundingBox())!.width);
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await expect(page.locator("[data-readiness]")).toBeVisible();

  // At 1280 px the rail starts as a 56 px strip; every row keeps its name. « or "[" opens and folds it, and a refresh keeps the choice.
  expect(await width()).toBe(56);
  await expect(rail.getByRole("button", { name: /^Client reply/ })).toHaveAttribute("title", /Client reply/);
  await rail.getByRole("button", { name: "Expand the menu" }).click();
  await expect.poll(width).toBe(180);
  await page.reload();
  await expect.poll(width).toBe(180);
  await page.keyboard.press("[");
  await expect.poll(width).toBe(56);
  await page.keyboard.press("[");
  await expect.poll(width).toBe(180);

  // One bar for the summary, one quiet line for what this is. The next step is the header's button only.
  expect((await page.locator("[data-readiness]").boundingBox())!.height).toBeLessThanOrEqual(56);
  await expect(page.locator("[data-brief-note]")).toContainText(/Example · saved AI result · Website · Business: Bakery/);
  await expect(page.locator("[data-next-step]")).toHaveCount(0);

  // Nothing is selected until something is picked; the panel never covers the message.
  const panel = page.locator("[data-side-panel]");
  const message = page.locator("[data-source-panel]");
  await expect(panel).toHaveCount(0);
  await message.locator('[data-tone="unclear"]').first().click();
  await expect(panel).toContainText("Why unclear");
  await expect.poll(async () => (await message.boundingBox())!.x + (await message.boundingBox())!.width <= (await panel.boundingBox())!.x).toBe(true);
  expect(await sideways()).toBeLessThanOrEqual(0);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  // The blockers are one click away, and each opens its own entry. Escape closes the list first.
  await page.locator("[data-blockers]").click();
  await expect(page.locator("[data-blocker-list]")).toContainText("Budget");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-blocker-list]")).toHaveCount(0);
  await page.locator("[data-blockers]").click();
  await page.locator("[data-blocker-list]").getByRole("button", { name: /Budget/ }).click();
  await expect(panel).toContainText("Why missing");
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toHaveCount(0);

  // The language and the ways to send are with the questions.
  const send = page.locator("#client-questions");
  await expect(send.getByRole("button", { name: "Hinglish" })).toBeVisible();
  await expect(send.getByRole("button", { name: "Copy client message" })).toBeVisible();

  // Closed for this brief: it stays closed.
  await page.getByRole("button", { name: "Hide this line for this brief" }).click();
  await page.reload();
  await expect(page.locator("[data-readiness]")).toBeVisible();
  await expect(page.locator("[data-brief-note]")).toHaveCount(0);
});

test("the Brief's side panel: what is open, a jump to each decision, and one set of export buttons", async ({ page }) => {
  await page.goto("/?example&notour");
  await tab(page, /^Brief/).click();
  await expect(page.locator("[data-print-brief]")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download PDF" })).toHaveCount(1);
  const side = page.locator("[data-brief-side]");
  await expect(side).toHaveCount(0);
  if (page.viewportSize()!.width < 1024) return expect(page.locator("[data-side-toggle]")).toHaveCount(0);
  await page.locator("[data-side-toggle]").click();
  await side.locator('[data-jump="budget"]').click();
  await expect(page.locator('[data-print-brief] [data-decision="budget"]')).toBeInViewport();
  await side.getByRole("button", { name: "Ask the client" }).click();
  await expect(page.locator("#client-questions")).toBeInViewport();
});

test("keys on Client reply: move, accept, reject and undo, never while typing", async ({ page }) => {
  test.skip(page.viewportSize()!.width < 1024, "keys are for a keyboard");
  await page.goto("/?example&notour");
  await tab(page, /^Client reply/).click();
  await page.getByRole("button", { name: "Try a sample reply" }).click();
  await page.getByRole("button", { name: /^Match/ }).click();
  const cards = page.locator("#client-reply [data-update]");
  await expect(cards.first()).toBeVisible();
  await expect(page.locator("[data-reply-keys]")).toContainText("accept");
  const all = await cards.count();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  // With no card picked, A only goes to the first one: nothing is accepted unseen.
  await page.keyboard.press("a");
  await expect(cards.first()).toBeFocused();
  await expect(cards).toHaveCount(all);
  await page.keyboard.press("j");
  await expect(cards.nth(1)).toBeFocused();
  await page.keyboard.press("k");
  await expect(cards.first()).toBeFocused();

  await page.keyboard.press("a");
  await expect(cards).toHaveCount(all - 1);
  await expect(cards.first()).toBeFocused();
  await page.keyboard.press("u");
  await expect(cards).toHaveCount(all);
  await page.keyboard.press("j");
  await page.keyboard.press("r");
  await expect(cards).toHaveCount(all - 1);
  await page.keyboard.press("?");
  await expect(page.locator("[data-reply-keys]")).toContainText("next or previous update");

  // In the reply box they are letters.
  await page.locator("#reply").click();
  await page.keyboard.type("kar aur jaldi");
  await expect(cards).toHaveCount(all - 1);
  await expect(page.locator("#reply")).toHaveValue("kar aur jaldi");
});

test("a file dropped anywhere on the landing page is added, and the page stays", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#request")).toBeEnabled();
  const drag = (type: string) =>
    page.evaluate((name) => {
      const data = new DataTransfer();
      data.items.add(new File(["27/12/2026, 10:00 - Riya: Need a website for my bakery\n27/12/2026, 10:01 - Riya: Launch by 15 January\n"], "WhatsApp Chat with Riya.txt", { type: "text/plain" }));
      document.querySelector("h1")!.dispatchEvent(new DragEvent(name, { dataTransfer: data, bubbles: true, cancelable: true }));
    }, type);
  await expect(async () => {
    await drag("dragenter");
    await expect(page.locator("[data-drop]")).toContainText("Drop to add", { timeout: 500 });
  }).toPass();
  await drag("drop");
  await expect(page.locator("[data-drop]")).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Added" })).toContainText("2 messages");
  await expect(page).toHaveURL(/\/$/);
});

test("Ask your brief: docked beside the brief on a wide screen, a sheet on a phone", async ({ page }) => {
  const wide = page.viewportSize()!.width >= 1280;
  await page.goto("/?example&notour");
  await tab(page, /^Review/).click();
  // On a phone it is only its icon, so it covers less of the client's message.
  if (page.viewportSize()!.width < 640) expect((await page.getByRole("button", { name: "Ask your brief" }).boundingBox())!.width).toBeLessThanOrEqual(50);
  await page.locator("[data-ask-open]").click();
  const panel = page.locator("[data-ask-panel]");
  await panel.getByLabel("Your question").fill("payment");
  await panel.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(panel.locator("[data-ask-entry]")).toContainText("online payments");
  // The AI is down: the closest lines, and never "hasn't mentioned".
  await page.route("**/api/ask", (r) => r.fulfill({ status: 503, json: { error: "busy" } }));
  await panel.getByLabel("Your question").fill("Is the client in a hurry?");
  await panel.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(panel.locator("[data-ask-entry]").last()).toContainText("ASAP");
  await expect(panel.locator("[data-ask-entry]").last()).toContainText("first message");
  await expect(panel).not.toContainText("hasn’t mentioned");
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (wide) {
    // It stays open from tab to tab, and never covers the work.
    for (const [name, seen] of [
      [/^Client reply/, "#client-reply"],
      [/^Brief/, "[data-print-brief]"],
      [/^Review/, "[data-sentence]"],
    ] as const) {
      await tab(page, name).click();
      const work = (await page.locator(seen).first().boundingBox())!;
      expect(work.x + work.width).toBeLessThanOrEqual((await panel.boundingBox())!.x);
      expect(await sideways()).toBeLessThanOrEqual(0);
    }
  }
  // A source shows the client's line: beside the panel, or with the sheet out of the way.
  await panel.locator('[data-ask-source="S4"]').first().click();
  await expect(page.locator('[data-sentence="S4"]').first()).toBeInViewport();
  await expect(panel).toHaveCount(wide ? 1 : 0);
  expect(await sideways()).toBeLessThanOrEqual(0);
});

test("the landing story: each step shows only its own frame, Pause stops where it is, reduced motion rests on the agreement", async ({ page }) => {
  // Each step takes 6 seconds; here 1.2, so the test sees a whole round.
  const quick = () => page.addStyleTag({ content: ".walk-progress { animation-duration: 1.2s !important }" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const story = page.locator("[data-walkthrough]");
  const frame = page.locator("[data-brief-preview]");
  const shown = () => frame.locator("[data-panel]").evaluateAll((all) => all.filter((e) => getComputedStyle(e).visibility === "visible").map((e) => (e as HTMLElement).dataset.panel));
  const step = (n: number) => expect(story).toHaveAttribute("data-step", String(n), { timeout: 8000 });
  await expect(page.locator("[data-walkthrough-toggle]")).toHaveText("Pause");
  const steps = page.locator("[data-walkthrough-steps] button");
  for (const [i, panels] of [["message"], ["message", "counts"], ["questions"], ["confirmation"]].entries()) {
    await steps.nth(i).click();
    await step(i + 1);
    expect(await shown()).toEqual(panels);
    await expect(story.locator('[aria-current="step"]')).toHaveCount(1);
  }
  await expect(frame).toContainText("2 Confirmed2 Unclear1 Later7 Missing1 Out of scope");
  // Playing goes on from the step it stopped at, through all four in order.
  await quick();
  await page.locator("[data-walkthrough-toggle]").click();
  await story.evaluate((e) => e.scrollIntoView({ block: "center" }));
  for (const n of [1, 2, 3, 4, 1, 2]) await step(n);
  await page.locator("[data-walkthrough-toggle]").click();
  const at = await story.getAttribute("data-step");
  await page.waitForTimeout(1800);
  await expect(story).toHaveAttribute("data-step", at!);
  await page.locator("[data-walkthrough-toggle]").click();
  await step((Number(at) % 4) + 1);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await step(4);
  expect(await shown()).toEqual(["confirmation"]);
  await expect(page.locator("[data-stamp]")).toBeVisible();
  await expect(page.locator("[data-walkthrough-toggle]")).toHaveCount(0);
});

test("one message, two answers in a line and a change of mind: the budget is read, and COD replaces online payments", async ({ page }) => {
  const text = "Hi bhaiya, bakery ke liye website chahiye. Customers online cake order kar sakein. Online payments bhi chahiye. Actually, let's start with COD, online payments later. Blog nahi chahiye. Budget around 30k, 15 January tak live karna hai.";
  const sentences = splitSentences(text);
  // What the AI answered on the live site for this message: a date for the last line, and no budget.
  const candidates = ([
    ["Online cake ordering", "online_ordering", "required", "S2", "Customers online cake order kar sakein"],
    ["Online payments", "payment", "required", "S3", "Online payments bhi chahiye"],
    ["COD", "payment", "required", "S4", "let's start with COD"],
    ["Online payments postponed", "payment", "tentative", "S4", "online payments later"],
    ["Blog", "blog", "excluded", "S5", "Blog nahi chahiye"],
    ["Live by 15 January", "launch_date", "required", "S6", "15 January tak live karna hai"],
  ] as const).map(([label, decision, modality, sentenceId, quote]) => ({ label, decision, modality, sentenceId, quote }));
  const brief = buildBrief(text, sentences, { candidates, vagueTerms: [] }, new Date());
  await page.route("**/api/analyze", (route) => route.fulfill({ json: { ...brief, sentences, meta: { model: "m", ms: 1, reviewMs: null, reviewStatus: "disabled" } } }));
  await page.goto("/?notour");
  await page.locator("#request").fill(text);
  await page.getByRole("button", { name: /^Analyze/ }).click();
  await expect(page.locator('[data-tile="budget"]')).toContainText("Around ₹30k");
  await expect(page.locator('[data-tile="budget"]')).toHaveAttribute("data-tile-state", "settled");
  await expect(page.locator('[data-tile="payment"]')).toHaveAttribute("data-tile-state", "settled");
  await expect(page.locator('[data-tile="payment"]')).toContainText("COD");
  await expect(page.locator('[data-tile="payment"]')).not.toContainText(/online payments/i);
  await expect(page.locator('[data-sentence="S3"]').first()).toContainText("replaced by S4");
  await expect(page.locator("#client-questions")).not.toContainText(/budget/i);
  expect(await fits(page)).toBe(true);
  await tab(page, /^Brief/).click();
  const scope = page.locator('[data-print-brief] [data-doc-section="scope"]');
  await expect(scope).toContainText(/Later \/ future phase[\s\S]*online payments later/i);
  await expect(scope).not.toContainText("Online payments bhi chahiye");
});

test("Ctrl+Enter in the message box is the Analyze button: off while the button is off, once when it is on", async ({ page, calls }) => {
  await page.goto("/?notour");
  const box = page.locator("#request");
  await box.fill("Hi");
  await expect(page.getByRole("button", { name: /^Analyze/ })).toBeDisabled();
  await box.press("Control+Enter");
  await expect(box).toHaveValue("Hi");
  expect(calls).toEqual([]);
  await box.fill(REQUEST);
  await box.press("Enter");
  expect(calls).toEqual([]);
  await box.fill(REQUEST);
  await box.press("Control+Enter");
  await expect(page.locator("[data-readiness]")).toContainText("Not ready to quote");
  expect(calls).toEqual(["/api/analyze"]);
});

test("the guided tour, start to finish: every step is on screen, and none hides the button it talks about", async ({ page, calls }) => {
  const wide = page.viewportSize()!.width >= 1024;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?demo=bakery&notour");
  await expect(page.locator("[data-readiness]")).toBeVisible();
  await page.getByRole("button", { name: "How it works" }).filter({ visible: true }).first().click();
  const popover = page.locator(".driver-popover");
  const on = (anchor: string) => expect(page.locator(`[data-tour="${anchor}"].driver-active-element`)).toBeVisible();
  const steps: [title: string, anchor: string][] = [
    ["How much is settled", "scores"],
    ["Project checklist", "checklist"],
    ["The client’s message", "source"],
    ["What the highlights mean", "legend"],
    ["Exact words", "confirmed-row"],
    ["Client questions", "questions"],
    ...(wide ? ([["Tools", "tools"]] as [string, string][]) : []),
    ["Next: the client replies", "tab-reply"],
    ["Try a sample reply", "sample-reply"],
    ["Match client reply", "match-reply"],
    ["Proposed updates", "proposal-card"],
    // The keys need a mouse and a keyboard: a phone goes past them.
    ...(wide ? ([["Keyboard", "reply-keys"]] as [string, string][]) : []),
    ["Accept all clear", "accept-all-clear"],
    ["A changed mind", "conflict-card"],
    ["Next: the final brief", "tab-brief"],
    ["Summary", "brief-summary"],
    ["Decisions", "brief-decisions"],
    ["Deliverables", "brief-deliverables"],
    ["Open questions", "brief-questions"],
    ["Client sign-off", "brief-share"],
  ];
  for (const [title, anchor] of steps) {
    await expect(popover.locator(".driver-popover-title")).toHaveText(title);
    await on(anchor);
    await expect(popover).toBeInViewport({ ratio: 1 });
    if (anchor === "questions") {
      const copy = (await page.getByRole("button", { name: "Copy client message" }).filter({ visible: true }).first().boundingBox())!;
      const box = (await popover.boundingBox())!;
      expect(copy.x + copy.width <= box.x || box.x + box.width <= copy.x || copy.y + copy.height <= box.y || box.y + box.height <= copy.y).toBe(true);
    }
    if (anchor !== "brief-share") await popover.locator(".br-tour-primary").click();
  }
  await expect(page.locator('[data-tour="brief-share"]')).toHaveText("Share for confirmation");
  await popover.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(popover).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("the 60-second story plays by itself, stops for good when you take over, and ends on the example", async ({ page, calls }) => {
  const story = page.locator("[data-story-tour]");
  const at = (n: number) => expect(story.locator("[data-story-step]")).toHaveAttribute("data-story-step", String(n));
  const open = () => page.getByRole("button", { name: "Watch the 60-second story" }).click();
  const toggle = story.locator("[data-story-toggle]");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await open();
  await expect(story.locator("[data-story-bar]")).toHaveCSS("animation-duration", "10s");
  await story.getByRole("button", { name: "Leave" }).click();

  // Each step takes 10 seconds; here 0.8, so the test sees it play to the end.
  await page.addStyleTag({ content: "[data-story-bar] { animation-duration: 0.8s !important }" });
  await open();
  for (const n of [1, 2, 3]) await at(n);
  await toggle.click();
  await expect(toggle).toHaveText("Play");
  const held = await story.locator("[data-story-step]").getAttribute("data-story-step");
  await page.waitForTimeout(1500);
  await at(Number(held));
  await toggle.click();
  await at(6);
  await expect(toggle).toHaveCount(0);
  await expect(story.locator("[data-story-bar]")).toHaveCount(0);
  await at(6);
  await story.getByRole("button", { name: "Close" }).click();

  // Next, a key or a click inside: it waits for you from then on.
  for (const takeOver of [() => story.getByRole("button", { name: "Next" }).click(), () => page.keyboard.press("ArrowRight"), () => story.locator("h2").click()]) {
    await open();
    await takeOver();
    await expect(toggle).toHaveText("Play");
    const step = await story.locator("[data-story-step]").getAttribute("data-story-step");
    await page.waitForTimeout(1200);
    await at(Number(step));
    await page.keyboard.press("Escape");
    await expect(story).toHaveCount(0);
  }

  // Reduced motion: by click only. Each grey box is as tall as what it holds.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open();
  await expect(toggle).toHaveCount(0);
  for (let n = 1; n <= 6; n++) {
    await at(n);
    const spare = await story.locator("[data-story-scene]").evaluate((e) => {
      const inside = document.createRange();
      inside.selectNodeContents(e);
      return e.getBoundingClientRect().height - inside.getBoundingClientRect().height;
    });
    expect(spare).toBeLessThan(48);
    if (n === 3) await expect(story).toContainText("BriefReady picked the website checklist.");
    if (n < 6) await story.getByRole("button", { name: "Next" }).click();
  }
  await expect(story).toContainText("a change request with its own fee and days");
  expect(await fits(page)).toBe(true);
  await story.getByRole("button", { name: "Open this example" }).click();
  await expect(page.locator("[data-readiness]")).toBeVisible();
  expect(calls).toEqual([]);
});
