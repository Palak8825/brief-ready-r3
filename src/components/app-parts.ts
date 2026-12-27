import { laterPart } from "@/components/later-part";

// An open brief shows Review; the landing page, the other tabs and the Ask panel come on their own, so a phone has less to load first.
export const inputPart = laterPart(() => import("@/components/InputScreen").then((m) => m.InputScreen));
export const askPart = laterPart(() => import("@/components/AskPanel").then((m) => m.AskPanel));
export const TAB_PARTS = {
  suggestions: laterPart(() => import("@/components/SuggestionsScreen").then((m) => m.SuggestionsScreen)),
  reply: laterPart(() => import("@/components/ReplyScreen").then((m) => m.ReplyScreen)),
  brief: laterPart(() => import("@/components/BriefScreen").then((m) => m.BriefScreen)),
};

// The landing page's own top is on screen (LandingTop.tsx hides it when a brief is opening): ask for the rest of
// that page now, before the app's rules have even started. FreshBriefApp imports this file first for that reason.
// The sign-off demo opens on Client reply: its code is asked for just as early.
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("demo") === "confirmation") TAB_PARTS.reply.load().catch(() => {});
if (typeof document !== "undefined" && document.getElementById("landing-shell")?.style.display === "") inputPart.load().catch(() => {});
