/** The judges' sample link. Apart from judge-demo.ts, so a real client's page doesn't load the demos. */
export const SAMPLE_LINK_KEY = "briefready:sample-link";
/** When that link was made: the freelancer's side shows "Link made" from it, so it never comes after "Seen". */
export const SAMPLE_MADE_KEY = "briefready:sample-link-made";
export const SAMPLE_ANSWERED_KEY = "briefready:sample-answered";
/** The same two for Meera's brief, the judges' story: its reply never lands in the other example. */
export const STORY_LINK_KEY = "briefready:story-link";
export const STORY_MADE_KEY = "briefready:story-link-made";

/** Chapter 4: the address of the change link just made, so the phone beside the brief opens it. Written only for Meera's example. */
export const STORY_CHANGE_KEY = "briefready:story-change-link";

/** Called when a reply is sent: only a sample link is noted: the brief waiting for it looks at once, and the judges' page opens an unanswered one next time. A real client's link changes nothing. */
export function noteSampleAnswered(linkId: string | null): void {
  try {
    if (linkId && ([SAMPLE_LINK_KEY, STORY_LINK_KEY].some((key) => localStorage.getItem(key) === linkId) || localStorage.getItem(STORY_CHANGE_KEY)?.endsWith(`.${linkId}`))) localStorage.setItem(SAMPLE_ANSWERED_KEY, linkId);
  } catch {
    // Storage blocked: the sample link is simply the same one next time.
  }
}
