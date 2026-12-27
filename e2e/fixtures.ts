import { test as base, type BrowserContext, type Page } from "@playwright/test";
import example from "../src/lib/example-fixture.json";

/** No live AI here: /api/analyze is answered from a committed result, any other AI call is cut off, and the server has no keys. */

const saved = example as unknown as { request: string; analysis: object };
/** Not the built-in example, word for word: the app sends it to the AI route like any request. */
export const REQUEST = `${saved.request} Thanks!`;

export async function scriptAi(context: BrowserContext) {
  const calls: string[] = [];
  await context.addInitScript(() => localStorage.setItem("briefready:tour", "done"));
  await context.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    // The sign-off link's own storage is the real route, in memory on this server.
    if (path.startsWith("/api/confirm-reply")) return route.continue();
    calls.push(path);
    if (path === "/api/analyze") return route.fulfill({ json: saved.analysis });
    return route.abort();
  });
  return calls;
}

/** `calls`: the AI routes a test used. */
export const test = base.extend<{ calls: string[] }>({
  calls: [async ({ context }, use) => use(await scriptAi(context)), { auto: true }],
});

export const tab = (page: Page, name: RegExp) => page.getByRole("navigation", { name: "Stages" }).getByRole("button", { name });
/** Nothing on the page is wider than the screen. */
export const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
