import { buildChecklist, type ChecklistDecision } from "./checklist";
import type { BriefEdits } from "./brief-doc";
import { designDirectionsFor, directionValue } from "./design-directions";
import { BUSINESS_NAMES, detectionReason, suggestionsFor, typeOf, type ProjectType, type Suggestion } from "./project-type";
import { buildQuestions } from "./questions";
import type { AnalyzeResponse } from "./types";

/**
 * Business suggestions and the checklist switch, layered on the analysis
 * without touching the client's evidence: a suggestion is never an item,
 * never Confirmed and never quoted as the client's words.
 */

/** Shown wherever a used suggestion appears: it is yours, suggested by code. */
export const SUGGESTION_DETAIL = "suggested by BriefReady, not the client’s words";

/** "Ideas for a clinic website · not client requirements": over the few shown on Review. */
export function ideasHeading(analysis: Pick<AnalyzeResponse, "projectType" | "business">): string {
  const type = typeOf(analysis);
  const what = type === "logo" ? "logo" : type === "mobile_app" ? "mobile app" : analysis.business ? `${BUSINESS_NAMES[analysis.business.type].toLowerCase()} website` : "website";
  return `Ideas for a ${what} · not client requirements`;
}

/** What allSuggestions reads: the client's lines (for the design direction), the type, the business and the checklist. */
type SuggestionSource = Pick<AnalyzeResponse, "checklist" | "projectType" | "business"> & { sentences: readonly AnalyzeResponse["sentences"][number][]; items?: AnalyzeResponse["items"] };

/** Design directions as suggestions: palette, fonts and layout to propose; settles the style row when used. */
function designSuggestions(analysis: SuggestionSource): Suggestion[] {
  const type = typeOf(analysis);
  const what = type === "logo" ? "logo" : type === "mobile_app" ? "app" : "site";
  return designDirectionsFor(analysis.sentences, type).map((d) => ({
    id: d.id,
    kind: "style" as const,
    label: d.name,
    value: directionValue(d),
    question: `Which feel suits your ${what}: ${d.name.toLowerCase()}, or something else? Any ${what}s you like?`,
    design: d,
  }));
}

/**
 * Every suggestion for this brief, recomputed by code: the business's or
 * project type's commonly missed decisions, then two design directions.
 */
export function allSuggestions(analysis: SuggestionSource): Suggestion[] {
  return [...suggestionsFor(typeOf(analysis), analysis.business), ...designSuggestions(analysis)];
}

/** A website whose business has no pages of its own on the checklist. */
export const DEFAULT_PAGES = "Home, About, Services, Contact";

/**
 * What to propose when the client leaves a decision to you ("u decide"): the
 * checklist's pages for this business, or the first design direction for the
 * style. Null where the checklist suggests nothing: you write it yourself.
 */
export function suggestedValue(analysis: SuggestionSource, decision: ChecklistDecision): string | null {
  if (decision === "pages" && typeOf(analysis) === "website") return allSuggestions(analysis).find((s) => s.kind === "pages")?.value ?? DEFAULT_PAGES;
  if (decision === "visual_style") return allSuggestions(analysis).find((s) => s.kind === "style")?.value ?? null;
  return null;
}

/** The suggestions you used, in their order. */
export function usedSuggestions(analysis: SuggestionSource, edits: Pick<BriefEdits, "suggestions">): Suggestion[] {
  return allSuggestions(analysis).filter((s) => edits.suggestions?.[s.id] === "used");
}

const settledRow = (analysis: SuggestionSource, decision: string) => analysis.checklist.some((r) => r.decision === decision && r.state === "Settled");

/** The client already asked for it, or ruled it out, in a line of their own: then it is theirs, not our idea. */
export const coveredByClient = (s: Suggestion, items: AnalyzeResponse["items"] = []): boolean =>
  !!s.covers && items.some((i) => i.status !== "Rejected" && i.status !== "Superseded" && s.covers!.test(`${i.label} ${i.quote}`));

/**
 * Still offered: neither used nor dismissed. A pages suggestion only while
 * Pages is unsettled; design directions only while the style is unsettled
 * and none of them is used yet.
 */
export function openSuggestions(analysis: SuggestionSource, edits: Pick<BriefEdits, "suggestions">): Suggestion[] {
  const all = allSuggestions(analysis);
  const styleUsed = all.some((s) => s.kind === "style" && edits.suggestions?.[s.id] === "used");
  return all.filter((s) => {
    if (edits.suggestions?.[s.id] || coveredByClient(s, analysis.items)) return false;
    if (s.kind === "pages") return !settledRow(analysis, "pages");
    if (s.kind === "style") return !styleUsed && !settledRow(analysis, "visual_style");
    return true;
  });
}

/** How many suggestions are still waiting: the Review tab's "N suggestions →" link. */
export const suggestionCount = (analysis: SuggestionSource, edits: Pick<BriefEdits, "suggestions">) => openSuggestions(analysis, edits).length;

/**
 * The scores once suggestions are used: each used decision is one more
 * decision, settled by you (+1 addressed, +1 settled, +1 to both totals);
 * used suggested pages settle the Pages decision, and a used design
 * direction the style decision, if still open. Unused suggestions change
 * nothing. Nothing else in the analysis changes.
 */
export function withSuggestions(analysis: AnalyzeResponse, edits: Pick<BriefEdits, "suggestions">): AnalyzeResponse {
  const used = usedSuggestions(analysis, edits);
  if (used.length === 0) return analysis;
  let { coverage, resolution } = analysis;
  for (const s of used) {
    if (s.kind === "decision") {
      coverage = { num: coverage.num + 1, den: coverage.den + 1 };
      resolution = { num: resolution.num + 1, den: resolution.den + 1 };
      continue;
    }
    const row = analysis.checklist.find((r) => r.decision === (s.kind === "pages" ? "pages" : "visual_style"));
    if (!row || row.state === "Settled") continue;
    if (row.state === "Missing") coverage = { ...coverage, num: coverage.num + 1 };
    resolution = { ...resolution, num: resolution.num + 1 };
  }
  return { ...analysis, coverage, resolution };
}

/**
 * "Change ▾" on the checklist: the same items (the client's evidence is
 * untouched), with the chosen type's checklist and questions. Code only:
 * no AI call. Business suggestions apply to websites only.
 */
export function withProjectType(analysis: AnalyzeResponse, type: ProjectType): AnalyzeResponse {
  const current = analysis.projectType;
  const detected = current?.source === "you" ? current.detected : current;
  const projectType = type === current?.type ? current : type === detected?.type ? detected : { type, source: "you" as const, ...(detected && { detected }) };
  const { rows, coverage, resolution } = buildChecklist(analysis.items, type);
  const questions = buildQuestions(analysis.items, rows, analysis.sentences, type, (d) => suggestedValue({ ...analysis, projectType, checklist: rows }, d));
  const suggestions = suggestionsFor(type, analysis.business);
  const next: AnalyzeResponse = { ...analysis, projectType, checklist: rows, coverage, resolution, questions };
  if (suggestions.length) next.suggestions = suggestions;
  else delete next.suggestions;
  return next;
}

export { detectionReason };
