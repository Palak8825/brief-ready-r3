/**
 * Generates src/lib/type-examples.json: the real pipeline's output for the
 * mobile app and logo examples (src/lib/type-examples.ts), so they open with no
 * AI call. Needs the main model and its second check: anything less is not saved.
 *
 * Run once per PROMPT_VERSION (keys come from .env.local and are never printed):
 *   npx jiti scripts/generate-type-examples.ts
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeRequest } from "../src/lib/analyze";
import { CLASSIFY_SPEC, createGeminiCall, DEFAULT_GEMINI_MODEL, TYPE_EXTRACTION_SPEC } from "../src/lib/gemini";
import { PROMPT_VERSION } from "../src/lib/prompt-version";
import { geminiReviewSchema, REVIEW_INSTRUCTION } from "../src/lib/review";
import { TYPE_EXAMPLES } from "../src/lib/type-examples";

async function main() {
  process.loadEnvFile(join(process.cwd(), ".env.local"));
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set in .env.local");
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const review = createGeminiCall(apiKey, model, { systemInstruction: REVIEW_INSTRUCTION, responseSchema: geminiReviewSchema });
  const typeCalls = { typeCall: createGeminiCall(apiKey, model, TYPE_EXTRACTION_SPEC), classify: createGeminiCall(apiKey, model, CLASSIFY_SPEC) };
  const analyse = (text: string) => analyzeRequest(text, createGeminiCall(apiKey, model), model, new Date(), review, null, null, typeCalls);
  const [app, logo] = await Promise.all([analyse(TYPE_EXAMPLES.app.request), analyse(TYPE_EXAMPLES.logo.request)]);
  for (const a of [app, logo]) {
    console.log(`\n${a.projectType?.type}, ${a.resolution.num} of ${a.resolution.den} settled, review ${a.meta.reviewStatus}`);
    for (const i of a.items) console.log(`  ${i.status.padEnd(10)} ${i.decision.padEnd(16)} ${i.label} · “${i.quote}” · ${i.reasons.join("; ")}`);
    console.log(`  questions: ${a.questions.map((q) => q.text).join(" | ")}`);
    if (a.meta.reviewStatus !== "done") throw new Error("the second check didn't run; not saved");
  }
  const fixture = { promptVersion: PROMPT_VERSION, model, app: { request: TYPE_EXAMPLES.app.request, analysis: app }, logo: { request: TYPE_EXAMPLES.logo.request, analysis: logo } };
  writeFileSync(join(process.cwd(), "src/lib/type-examples.json"), `${JSON.stringify(fixture, null, 2)}\n`);
}

main().catch((error: unknown) => {
  // The message only: never the key or a raw provider payload.
  console.error("Failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown error");
  process.exit(1);
});
