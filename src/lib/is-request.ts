import { namesProject } from "./project-type";
import { isFreelancerLine } from "./sentences";
import type { AnalyzeResponse } from "./types";

/** An off-topic message ("hey bro, how was the match?"): no brief is made from it. */
export const NOT_A_REQUEST = "This doesn’t look like a project request yet. Paste the client’s message about the work.";

/**
 * True when some sentence is about work: a project, an item, a note or
 * something asked of you, or a word like "website", "app" or "logo".
 * Everything the AI returned was already checked against the client's words.
 */
export function carriesRequest(a: Pick<AnalyzeResponse, "project" | "items" | "notes" | "notUsed" | "sentences">): boolean {
  return (
    a.project.length > 0 ||
    a.items.some((i) => i.status !== "Rejected") ||
    a.notUsed.some((n) => n.askedYou) ||
    a.sentences.some((s) => !isFreelancerLine(s) && namesProject(s.text))
  );
}
