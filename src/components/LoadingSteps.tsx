"use client";

import { useEffect, useState } from "react";
import { Busy } from "@/components/MixedConversation";

/** What happens to a message, in order. The last step stays until the answer is here: nothing is ever called done early. */
export const LOADING_STEPS = ["Checking every quote…", "Sorting decisions…", "Drafting questions…"] as const;
/** When each step after the first starts, in ms. By time: the server reports nothing until it is done. */
export const STEP_AT = [1200, 2200, 3200] as const;
export const SLOW_AT = 10_000;
export const SLOW = "Still working, the AI is slow right now.";

/** The words to show this long after the start. Until the message is known to be about work, it is only being read: "Drafting questions…" would promise a brief. */
export function loadingWords(what: "message" | "reply", ms: number, known = true): string {
  if (ms >= SLOW_AT) return SLOW;
  if (!known) return `Reading the ${what}…`;
  const passed = STEP_AT.filter((at) => ms >= at).length;
  return passed === 0 ? `Reading the ${what}…` : LOADING_STEPS[passed - 1];
}

/** Named steps while a message is analysed or a reply is matched, instead of a bare spinner. */
export function LoadingSteps({ what, known = true }: { what: "message" | "reply"; /** False: nothing in the words names a project yet. */ known?: boolean }) {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const timers = [...STEP_AT, SLOW_AT].map((at) => setTimeout(() => setMs(at), at));
    return () => timers.forEach(clearTimeout);
  }, []);
  return <Busy>{loadingWords(what, ms, known)}</Busy>;
}
