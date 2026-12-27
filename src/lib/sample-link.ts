/** The judges' sample link. Apart from judge-demo.ts, so a real client's page doesn't load the demos. */
export const SAMPLE_LINK_KEY = "briefready:sample-link";
/** When that link was made: the freelancer's side shows "Link made" from it, so it never comes after "Seen". */
export const SAMPLE_MADE_KEY = "briefready:sample-link-made";
export const SAMPLE_ANSWERED_KEY = "briefready:sample-answered";

/** Called when a reply is sent: only the sample link is noted, so the judges' page opens an unanswered one next time. A real client's link changes nothing. */
export function noteSampleAnswered(linkId: string | null): void {
  try {
    if (linkId && localStorage.getItem(SAMPLE_LINK_KEY) === linkId) localStorage.setItem(SAMPLE_ANSWERED_KEY, linkId);
  } catch {
    // Storage blocked: the sample link is simply the same one next time.
  }
}
