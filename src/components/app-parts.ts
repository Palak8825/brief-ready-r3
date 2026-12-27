import { laterPart } from "@/components/later-part";

// An open brief shows Review; the landing page and the other tabs come on their own, so a phone has less to load first.
export const inputPart = laterPart(() => import("@/components/InputScreen").then((m) => m.InputScreen));
export const TAB_PARTS = {
  reply: laterPart(() => import("@/components/ReplyScreen").then((m) => m.ReplyScreen)),
  brief: laterPart(() => import("@/components/BriefScreen").then((m) => m.BriefScreen)),
};
