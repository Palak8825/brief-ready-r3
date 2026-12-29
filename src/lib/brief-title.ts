import { projectName, type BriefDoc } from "./brief-doc";
import { itemValue, projectNoun } from "./brief-document";
import { typeOf, BUSINESS_NAMES } from "./project-type";
import { isFreelancerLine } from "./sentences";
import type { AnalyzeResponse } from "./types";

/** The stored title of a brief whose message named no project. */
export const UNTITLED = "Untitled brief";

const ADDRESS = /\b[a-z0-9][a-z0-9-]*\.(?:com|in|co\.in|co\.uk|co|net|org|io|shop|store|biz|uk)\b/i;

const THING = { website: "Website", mobile_app: "Mobile app", logo: "Logo" };
/** After "website for" or before "ke liye": not a business. */
const NO_BUSINESS = /^(?:me|us|it|this|that|them|now|free|sale|android|ios|iphone|ipad|phones?|mobile|web|website|site|app|logo|customers?|clients?|users?|people|members|everyone|both|payments?|orders?|launch|delivery|pickup|abhi|iske|uske|is|us|isi|kis)\b/i;
const FOR_WORD = String.raw`(?!(?:and|or|with|which|that|who|where|so|to|in|on|at|by|from|please|is|are|ke|ka|ki|aur)\b)\p{L}[\p{L}'’&-]*`;
const FOR_NAME = new RegExp(String.raw`\b(?:app|web\s?site|site|store|logo)\s+for\s+(?:(?:my|our|a|an|the|new|small)\s+)*(${FOR_WORD}(?:\s+${FOR_WORD}){0,2})`, "iu");
const KE_LIYE = /(?:^|[\s,])((?:\p{L}[\p{L}'’&-]*\s+){1,4})ke\s+li(?:ye|e)\b/iu;
const KE_LIYE_LEAD = /^(?:(?:hi|hello|hey|namaste|bhaiya|bhai|ji|sir|madam|mujhe|mujhko|hume|humein|hum|apn[aei]|mer[aei]|ham[ae]a?r[aei]|ek|chhot[aei]|nay[aei]|na[iy]i)\s+)+/i;

/**
 * "Mobile app for gym", "Website for salon": what is being made and for whom,
 * from the client's own words, for a message the AI read no project from.
 */
function titleFromWords(analysis: Pick<AnalyzeResponse, "sentences" | "business" | "projectType">): string | null {
  const thing = THING[typeOf(analysis)];
  for (const s of analysis.sentences) {
    if (isFreelancerLine(s)) continue;
    const made = /\b(?:app|web\s?site|site|store|logo)\b/i.test(s.text);
    for (const m of [FOR_NAME.exec(s.text)?.[1], made ? KE_LIYE.exec(s.text)?.[1]?.replace(KE_LIYE_LEAD, "") : undefined]) {
      const name = m?.trim();
      if (name && !NO_BUSINESS.test(name)) return `${thing} for ${name}`.slice(0, 80);
    }
  }
  return analysis.business ? `${thing} for ${BUSINESS_NAMES[analysis.business.type].toLowerCase()}` : null;
}

/** The project's name from the analysis, else from the client's words. */
export function firstTitle(analysis: AnalyzeResponse, doc: BriefDoc): string {
  const name = projectName(doc);
  return name === "Untitled project" ? (titleFromWords(analysis) ?? UNTITLED) : name;
}

/**
 * A name for a brief that has none, from what the client settled: their web
 * address, their business, or the first features and pages. "" when nothing
 * settled gives a name: you type one.
 */
export function suggestTitle(analysis: AnalyzeResponse, doc: BriefDoc): string {
  const name = projectName(doc);
  if (name !== "Untitled project" && projectNoun(name)) return name;
  const thing = THING[typeOf(analysis)];
  const settled = analysis.items.filter((i) => i.status === "Confirmed" && !i.decidedValue);
  const address = settled.filter((i) => i.decision === "domain_hosting" && !i.quote.includes("@")).map((i) => ADDRESS.exec(i.quote)?.[0]).find(Boolean);
  if (address) return `${thing}: ${address.toLowerCase()}`;
  if (analysis.business) return `${BUSINESS_NAMES[analysis.business.type]} ${thing.toLowerCase()}`;
  const parts = doc.lines.filter((l) => l.section === "deliverables" && !l.hidden && settled.some((i) => (i.decision === "pages" || i.decision === "other" || i.decision === "online_ordering") && (l.id === `item:${i.id}` || l.id.startsWith(`item:${i.id}#`)))).map((l) => l.text);
  if (parts.length) return `${thing}: ${parts.slice(0, 2).join(", ")}`.slice(0, 80);
  const first = settled.find((i) => i.decision === "visual_style");
  return first ? `${thing}: ${itemValue(first)}`.slice(0, 80) : "";
}
