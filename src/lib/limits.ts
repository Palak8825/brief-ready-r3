/** Shared by the API route and the UI. Safe to import on the client. */
export const MIN_REQUEST_CHARS = 20;
export const MAX_REQUEST_CHARS = 4000;

/** The same message pasted twice (or more), nothing else: once. Any difference keeps the text as it is. */
export function withoutRepeat(text: string): string {
  const once = text.match(/^\s*(\S[\s\S]*?)(?:\s*\1)+\s*$/)?.[1].trim();
  return once && once.length >= MIN_REQUEST_CHARS ? once : text;
}
