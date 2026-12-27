import { projectName, type BriefDoc } from "./brief-doc";
import { itemValue, projectNoun } from "./brief-document";
import { typeOf, BUSINESS_NAMES } from "./project-type";
import type { AnalyzeResponse } from "./types";

/** The stored title of a brief whose message named no project. */
export const UNTITLED = "Untitled brief";

const ADDRESS = /\b[a-z0-9][a-z0-9-]*\.(?:com|in|co\.in|co\.uk|co|net|org|io|shop|store|biz|uk)\b/i;

/**
 * A name for a brief that has none, from what the client settled: their web
 * address, their business, or the first features and pages. "" when nothing
 * settled gives a name: you type one.
 */
export function suggestTitle(analysis: AnalyzeResponse, doc: BriefDoc): string {
  const name = projectName(doc);
  if (name !== "Untitled project" && projectNoun(name)) return name;
  const thing = { website: "Website", mobile_app: "Mobile app", logo: "Logo" }[typeOf(analysis)];
  const settled = analysis.items.filter((i) => i.status === "Confirmed" && !i.decidedValue);
  const address = settled.filter((i) => i.decision === "domain_hosting" && !i.quote.includes("@")).map((i) => ADDRESS.exec(i.quote)?.[0]).find(Boolean);
  if (address) return `${thing}: ${address.toLowerCase()}`;
  if (analysis.business) return `${BUSINESS_NAMES[analysis.business.type]} ${thing.toLowerCase()}`;
  const parts = doc.lines.filter((l) => l.section === "deliverables" && !l.hidden && settled.some((i) => (i.decision === "pages" || i.decision === "other" || i.decision === "online_ordering") && (l.id === `item:${i.id}` || l.id.startsWith(`item:${i.id}#`)))).map((l) => l.text);
  if (parts.length) return `${thing}: ${parts.slice(0, 2).join(", ")}`.slice(0, 80);
  const first = settled.find((i) => i.decision === "visual_style");
  return first ? `${thing}: ${itemValue(first)}`.slice(0, 80) : "";
}
