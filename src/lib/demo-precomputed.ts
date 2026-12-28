import { looksLikeAnalysis } from "./draft";
import { CAFE_LOGO_REQUEST } from "./judge-demo";
import { defaultTitle } from "./briefs";
import { buildConversation, conversationText, labelSentences, type ConversationPart } from "./conversation";
import { PROMPT_VERSION } from "./prompt-version";
import { typeExampleOf, type TypeExample } from "./type-examples";
import type { AnalyzeResponse } from "./types";

/**
 * The café logo and mixed-conversation demos, from the real pipeline's saved
 * output (scripts/generate-demo-fixtures.ts), so they run even when the AI is
 * down or out of quota. Loaded only when a demo needs it. Only these exact
 * texts are answered from here: any other text, or one word changed on "Check
 * the conversation", goes to the live AI. A fixture made with an older prompt
 * is never served.
 */

interface DemoFixtures {
  promptVersion: string;
  cafe: { request: string; analysis: AnalyzeResponse };
  mixed: { engine: "sarvam" | "gemini"; seconds: number; parts: ConversationPart[]; request: string; analysis: AnalyzeResponse };
}

type TypeFixtures = { promptVersion: string } & Record<TypeExample, { request: string; analysis: AnalyzeResponse }>;

/** The mobile app and logo examples (scripts/generate-type-examples.ts): a file of their own, loaded only when one is opened. */
async function typeExample(which: TypeExample): Promise<TypeFixtures[TypeExample] | null> {
  try {
    const f = (await import("./type-examples.json")).default as unknown as TypeFixtures;
    return f.promptVersion === PROMPT_VERSION ? f[which] : null;
  } catch {
    return null;
  }
}

/** Set once a demo has asked for it: no other analysis ever waits for this file. */
let loaded: DemoFixtures | null = null;

async function load(): Promise<DemoFixtures | null> {
  if (loaded) return loaded;
  try {
    const f = (await import("./demo-fixtures.json")).default as unknown as DemoFixtures;
    if (f.promptVersion === PROMPT_VERSION) loaded = f;
    return loaded;
  } catch {
    // Offline before the file was ever loaded: the live call runs, and says so if it can't.
    return null;
  }
}

/** The saved analysis of a demo's exact text, marked precomputed; null for anything else. */
export async function demoAnalysis(text: string): Promise<AnalyzeResponse | null> {
  const which = typeExampleOf(text);
  // The mixed example loads the file when it opens; the café logo is known by its text.
  const f = which ? null : text === CAFE_LOGO_REQUEST ? await load() : loaded;
  const demo = which ? await typeExample(which) : f && [f.cafe, f.mixed].find((d) => d.request === text);
  if (!demo || !looksLikeAnalysis(demo.analysis)) return null;
  const analysis = structuredClone(demo.analysis);
  return { ...analysis, meta: { ...analysis.meta, precomputed: true } };
}

/** Meera's brief for the judges' story: the mixed example, read and labelled (V1, SS3·L2) exactly as "Analyze" leaves it. */
export async function meeraBrief(): Promise<{ request: string; analysis: AnalyzeResponse; title: string } | null> {
  const f = await load();
  if (!f) return null;
  const { text, spans } = conversationText(buildConversation(f.mixed.parts));
  const saved = await demoAnalysis(text);
  if (!saved) return null;
  const analysis = { ...saved, sentences: labelSentences(saved.sentences, spans) };
  return { request: text, analysis, title: defaultTitle(text, analysis) };
}

/** The mixed example's voice note as it was written out, and its screenshots as they were read. */
export async function demoConversation(): Promise<Pick<DemoFixtures["mixed"], "parts" | "engine" | "seconds"> | null> {
  const f = await load();
  return f && { parts: structuredClone(f.mixed.parts), engine: f.mixed.engine, seconds: f.mixed.seconds };
}
