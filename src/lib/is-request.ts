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

/** The AI was too slow and the keyword rules found no project details either. */
export const NO_DETAILS = "The AI is slow right now, and our keyword check found no project details in this message. Edit it, or try again.";

/** Said between friends, never on its own about work. English and Hinglish. */
const SMALL_TALK =
  /\b(?:how (?:are|r) (?:you|u|things)|how(?:['’]?s| is| was) (?:it going|life|everything|(?:the|your|ur) (?:day|weekend|week|match|game|trip|holiday|vacation|party|movie|family|mom|dad|exam))|what['’]?s up|wass?up|good (?:morning|night|evening|afternoon)|happy (?:birthday|new year|diwali|holi)|(?:cricket|football) match|did you (?:watch|see) the (?:match|game|movie)|kaise? (?:ho|hai)|kya (?:haal|chal raha)|long time no see|miss(?:ed)? you|see you (?:soon|tomorrow|later|there)|let['’]?s (?:catch up|meet for|grab))\b/i;

/**
 * Any sign of work or of asking for something: then the AI reads it. Wide on
 * purpose: a request read as small talk is worse than a slow answer.
 */
const WORK =
  /\b(?:web|sites?|pages?|apps?|logos?|brand\w*|design\w*|develop\w*|build\w*|built|creat\w*|mak(?:e|ing)|made|need\w*|want\w*|requir\w*|projects?|work\w*|jobs?|clients?|customers?|business\w*|shops?|stores?|bakery|salon|clinic|caf[eé]s?|restaurants?|compan(?:y|ies)|brief|budget\w*|price\w*|pric\w*|cost\w*|quot(?:e|es|ation)|pay\w*|invoice\w*|upi|deadline\w*|launch\w*|live|deliver\w*|orders?|ordering|book(?:ing|ings)?|online|menu|content|photos?|pictures?|gallery|banner\w*|poster\w*|flyer\w*|cards?|domain|hosting|instagram|facebook|seo|updat\w*|chang\w*|add\w*|remov\w*|fix\w*|send|share|help\w*|can you|could you|please|pls|chahiye|chaiye|banan?\w*|banwa\w*|karna|karwa\w*|kaam|dukaan|paisa|paise|kitna|kitne|jaldi)\b|[₹$€£]|\d{3,}|https?:/i;

/**
 * Small talk that code can tell by itself ("hey bro, how was the match?"), so
 * the answer comes at once and no AI call is spent. Only when the message
 * says something people say to friends and nothing at all about work; anything
 * else, and any message not in Latin script, goes to the AI.
 */
export function clearlySmallTalk(text: string): boolean {
  return text.length <= 600 && /[a-z]/i.test(text) && !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text) && SMALL_TALK.test(text) && !WORK.test(text) && !namesProject(text);
}

/** The words name a project or ask for work: the loading line may talk about quotes and questions. */
export const soundsLikeWork = (text: string): boolean => namesProject(text) || WORK.test(text);
