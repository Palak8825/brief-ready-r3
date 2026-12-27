/**
 * Generates src/lib/example-fixture.json: the real pipeline's output for the
 * landing page's example request and its sample reply, so "Try an example"
 * and "Try a sample reply" need no model call.
 *
 * Run once per PROMPT_VERSION (it uses GEMINI_API_KEY from .env.local; the
 * key is never printed):
 *   npx jiti scripts/generate-example-fixture.ts
 * When only the code rules changed (a new checklist row), keep the committed
 * model output and run just the code steps and the reply match again:
 *   npx jiti scripts/generate-example-fixture.ts --keep-analysis
 *
 * It calls exactly what the two API routes call: extraction plus the AI
 * review, then the reply match with the questions the browser sends for the
 * untouched example brief.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeRequest } from "../src/lib/analyze";
import { finishBrief } from "../src/lib/brief";
import { buildBriefDoc, EMPTY_EDITS } from "../src/lib/brief-doc";
import { EXAMPLE_REQUEST, SAMPLE_REPLY } from "../src/lib/example";
import { CLASSIFY_SPEC, createGeminiCall, DEFAULT_GEMINI_MODEL, TYPE_EXTRACTION_SPEC } from "../src/lib/gemini";
import { PROMPT_VERSION } from "../src/lib/prompt-version";
import { matchContext } from "../src/lib/reply";
import { geminiMatchSchema, MATCH_INSTRUCTION, matchReply } from "../src/lib/reply-match";
import { geminiReviewSchema, REVIEW_INSTRUCTION } from "../src/lib/review";
import type { AnalyzeResponse } from "../src/lib/types";

const OUT = join(process.cwd(), "src/lib/example-fixture.json");

/** The committed items, with the checklist, questions and scores worked out again by today's code. */
function keptAnalysis(): AnalyzeResponse {
  const saved = JSON.parse(readFileSync(OUT, "utf8")) as { analysis: AnalyzeResponse };
  const { sentences, items, project, notes, vagueTerms, projectType, business, notUsed, meta } = saved.analysis;
  const unused = new Set(notUsed.map((n) => n.sentenceId));
  const usedSentenceIds = new Set(sentences.map((s) => s.id).filter((id) => !unused.has(id)));
  return { sentences, ...finishBrief({ items, project, notes: notes ?? [], vagueTerms, projectType: projectType!, business: business ?? null, usedSentenceIds }, sentences), meta };
}

async function main() {
  process.loadEnvFile(join(process.cwd(), ".env.local"));
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set in .env.local");
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const now = new Date();

  const review = createGeminiCall(apiKey, model, { systemInstruction: REVIEW_INSTRUCTION, responseSchema: geminiReviewSchema });
  // As the route calls it: website extraction (the example is a website), the review, and the project-type call.
  const typeCalls = { typeCall: createGeminiCall(apiKey, model, TYPE_EXTRACTION_SPEC), classify: createGeminiCall(apiKey, model, CLASSIFY_SPEC) };
  const analysis = process.argv.includes("--keep-analysis") ? keptAnalysis() : await analyzeRequest(EXAMPLE_REQUEST, createGeminiCall(apiKey, model), model, now, review, null, null, typeCalls);

  // The questions the browser sends for the example brief before any edit (BriefApp.matchClientReply).
  const doc = buildBriefDoc(analysis, EMPTY_EDITS);
  const shown = new Map(doc.questions.map((q) => [q.id, q.text]));
  const questions = matchContext(analysis, (id) => shown.get(id));
  const call = createGeminiCall(apiKey, model, { systemInstruction: MATCH_INSTRUCTION, responseSchema: geminiMatchSchema });
  const match = await matchReply(SAMPLE_REPLY, questions, call, model, 1, now);

  const fixture = {
    promptVersion: PROMPT_VERSION,
    model,
    request: EXAMPLE_REQUEST,
    analysis,
    match: { reply: SAMPLE_REPLY, firstSentence: 1, questions, result: match },
  };
  writeFileSync(OUT, `${JSON.stringify(fixture, null, 2)}\n`);
  console.log(
    `Wrote ${OUT}: ${analysis.items.length} items, ${analysis.questions.length} questions, review ${analysis.meta.reviewStatus}, ` +
      `${match.proposals.length} reply proposals (model ${model}, prompt ${PROMPT_VERSION}).`,
  );
}

main().catch((error: unknown) => {
  // The message only: never the key or a raw provider payload.
  console.error("Failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
