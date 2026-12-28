import type { AskAnswer, AskRequest } from "./ask-answer";
import { precomputedChange } from "./change-match";
import { contactMask } from "./contact-mask";
import { demoAnalysis } from "./demo-precomputed";
import { precomputedAnalysis, precomputedMatch } from "./example-precomputed";
import { GENERIC_ERROR, inTime } from "./errors";
import { AI_BUSY, apiErrorMessage } from "./rate-limit-message";
import type { MatchQuestion, MatchResult } from "./reply";
import type { AnalyzeResponse } from "./types";

/**
 * The browser's calls to the API. The example request and its sample reply
 * (and the judges' two other demos, demo-precomputed.ts) are answered from the
 * committed precomputed result first: no request at all (see example-precomputed.ts). `fetcher` is swappable in tests.
 */

export const OFFLINE = "Couldn’t reach BriefReady. Check your connection and try again; your text is still here.";

/** A failed call. `aiDown`: the AI can't be reached (busy, broken, too slow or offline), not something wrong with the text or our own limit. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly aiDown: boolean,
  ) {
    super(message);
  }
}

const postJson = <T,>(fetcher: typeof fetch, url: string, body: unknown): Promise<T> => inTime(send<T>(fetcher, url, body));

async function send<T>(fetcher: typeof fetch, url: string, body: unknown): Promise<T> {
  const res = await fetcher(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {
    // The browser's own words ("Failed to fetch") say nothing useful.
    throw new ApiError(OFFLINE, true);
  });
  const data: unknown = await res.json().catch(() => null);
  // The server's message, or "Too many requests from this network…" for the rate limit.
  if (!res.ok) {
    const message = apiErrorMessage(data, res.status);
    throw new ApiError(message, res.status >= 500 || message === AI_BUSY);
  }
  // An answer cut off on the way, or a sign-in page from the network: never read as a result.
  if (typeof data !== "object" || data === null) throw new ApiError(GENERIC_ERROR, true);
  return data as T;
}

/** Phone numbers and emails stay in the browser: hidden in what is sent, put back in the answer. */
async function postHidden<T>(fetcher: typeof fetch, url: string, body: unknown): Promise<T> {
  const contacts = contactMask(body);
  return contacts.restore(await postJson<T>(fetcher, url, contacts.hide(body)));
}

/** `you`: a chat's "Which one is you?" choice. Sent only when set, so a plain request's body is unchanged. */
export async function analyzeText(text: string, fetcher: typeof fetch = fetch, you?: string): Promise<AnalyzeResponse> {
  const saved = you ? null : (precomputedAnalysis(text) ?? (await demoAnalysis(text)));
  return saved ?? postHidden<AnalyzeResponse>(fetcher, "/api/analyze", { text, ...(you && { you }) });
}

/** "Ask your brief": an answer the server has checked against the client's lines. */
export const askAi = (request: AskRequest, fetcher: typeof fetch = fetch): Promise<AskAnswer> => postHidden<AskAnswer>(fetcher, "/api/ask", request);

export async function matchText(
  reply: string,
  questions: MatchQuestion[],
  firstSentence: number,
  fetcher: typeof fetch = fetch,
): Promise<MatchResult> {
  const saved = precomputedMatch(reply, questions, firstSentence) ?? (await precomputedChange(reply, questions, firstSentence).catch(() => null));
  return saved ?? postHidden<MatchResult>(fetcher, "/api/match-reply", { reply, questions, firstSentence });
}
