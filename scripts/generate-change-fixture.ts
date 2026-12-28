/**
 * Generates src/lib/change-fixture.json: the real reply matching of Meera's
 * later message against the brief she agreed to, so the judges' chapter 4
 * needs no model call.
 *
 * Run once per PROMPT_VERSION, after scripts/generate-demo-fixtures.ts (it uses
 * GEMINI_API_KEY from .env.local; the key is never printed):
 *   npx jiti scripts/generate-change-fixture.ts
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { agreedMeera, isAgreed, laterQuestions } from "../src/lib/change-demo";
import { LATER_MESSAGE, type ChangeFixture } from "../src/lib/change-match";
import { meeraBrief } from "../src/lib/demo-precomputed";
import { createGeminiCall, DEFAULT_GEMINI_MODEL } from "../src/lib/gemini";
import { PROMPT_VERSION } from "../src/lib/prompt-version";
import { geminiMatchSchema, MATCH_INSTRUCTION, matchReply } from "../src/lib/reply-match";

const OUT = join(process.cwd(), "src/lib/change-fixture.json");

async function main() {
  process.loadEnvFile(join(process.cwd(), ".env.local"));
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set in .env.local");
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const meera = await meeraBrief();
  if (!meera) throw new Error("Meera's brief is stale: run scripts/generate-demo-fixtures.ts first");
  const demo = agreedMeera(meera.analysis, meera.title, new Date().toISOString());
  if (!isAgreed(demo)) throw new Error("Meera's brief is not agreed");
  const questions = laterQuestions(meera.analysis, demo);
  const firstSentence = demo.replies.sentences.length + 1;
  const call = createGeminiCall(apiKey, model, { name: "match", systemInstruction: MATCH_INSTRUCTION, responseSchema: geminiMatchSchema });
  const result = await matchReply(LATER_MESSAGE, questions, call, model, firstSentence);
  const fixture: ChangeFixture = { promptVersion: PROMPT_VERSION, model, reply: LATER_MESSAGE, firstSentence, questions, result };
  writeFileSync(OUT, `${JSON.stringify(fixture, null, 2)}\n`);
  console.log(`Wrote ${OUT}: ${result.proposals.length} proposals (model ${model}, prompt ${PROMPT_VERSION}).`);
}

main().catch((error: unknown) => {
  // The message only: never the key or a raw provider payload.
  console.error("Failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
