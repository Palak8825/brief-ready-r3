import { browserStorage } from "./draft";

/** Your name, on your sign-off links, the client's page and the PDF: kept in this browser for every brief. */
export const NAME_KEY = "briefready:my-name";

/** Null until you were asked; "" when you skipped it. */
export const readName = (): string | null => browserStorage()?.getItem(NAME_KEY) ?? null;

export function writeName(name: string): void {
  try {
    browserStorage()?.setItem(NAME_KEY, name);
  } catch {
    // Storage full or blocked: the name is only asked again next time.
  }
}
