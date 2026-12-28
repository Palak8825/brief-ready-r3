import { laterPart } from "@/components/later-part";
import { readAddress } from "@/lib/brief-address";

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
// A sign-off demo opens on Client reply: its code is asked for just as early.
// So is the stage a brief's address names.
if (typeof location !== "undefined") {
  const params = new URLSearchParams(location.search);
  const view = ["confirmation", "signoff"].includes(params.get("demo") ?? "") ? "reply" : (readAddress(params)?.view ?? "review");
  if (view !== "review") TAB_PARTS[view].load().catch(() => {});
}
if (typeof document !== "undefined" && document.getElementById("landing-shell")?.style.display === "") inputPart.load().catch(() => {});
