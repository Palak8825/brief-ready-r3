/**
 * Generates src/lib/demo-fixtures.json: the real pipeline's output for the
 * judges' two other demos, so they run with no AI call at all: the café logo
 * request, and the mixed conversation (one voice note, three screenshots).
 *
 * Run once per PROMPT_VERSION, with a local server running for the voice note
 * and the screenshots (keys come from .env.local and are never printed):
 *   npx jiti scripts/generate-demo-fixtures.ts http://localhost:3000
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeRequest } from "../src/lib/analyze";
import { buildConversation, conversationText, labelSentences, type ConversationPart } from "../src/lib/conversation";
import { bubblesFromText } from "../src/lib/conversation-client";
import { CLASSIFY_SPEC, createGeminiCall, DEFAULT_GEMINI_MODEL, TYPE_EXTRACTION_SPEC } from "../src/lib/gemini";
import { CAFE_LOGO_REQUEST } from "../src/lib/judge-demo";
import { PROMPT_VERSION } from "../src/lib/prompt-version";
import { geminiReviewSchema, REVIEW_INSTRUCTION } from "../src/lib/review";
import type { AnalyzeResponse } from "../src/lib/types";

const BASE = process.argv[2] ?? "http://localhost:3000";
const VOICE_SECONDS = 10.8;

async function post(route: string, field: string, path: string, type: string, extra: Record<string, string> = {}) {
  const body = new FormData();
  body.append(field, new Blob([readFileSync(path)], { type }), path.split("/").pop());
  for (const [k, v] of Object.entries(extra)) body.append(k, v);
  const res = await fetch(`${BASE}${route}`, { method: "POST", body });
  if (!res.ok) throw new Error(`${route} answered ${res.status}`);
  return res.json();
}

async function main() {
  process.loadEnvFile(join(process.cwd(), ".env.local"));
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set in .env.local");
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const now = new Date();
  const review = createGeminiCall(apiKey, model, { systemInstruction: REVIEW_INSTRUCTION, responseSchema: geminiReviewSchema });
  const typeCalls = { typeCall: createGeminiCall(apiKey, model, TYPE_EXTRACTION_SPEC), classify: createGeminiCall(apiKey, model, CLASSIFY_SPEC) };
  const analyse = (text: string) => analyzeRequest(text, createGeminiCall(apiKey, model), model, now, review, null, null, typeCalls);

  const voice = await post("/api/transcribe", "audio", "public/demo/voice-note.wav", "audio/wav", { seconds: String(VOICE_SECONDS) });
  const shots = await Promise.all([1, 2, 3].map((n) => post("/api/read-screenshot", "image", `public/demo/chat-${n}.png`, "image/png")));
  const parts: ConversationPart[] = [
    { kind: "voice", transcript: voice.text },
    ...shots.map((s) => ({ kind: "screenshot" as const, bubbles: s.bubbles?.length ? s.bubbles : bubblesFromText(s.text) })),
  ];
  const { text } = conversationText(buildConversation(parts));
  const [cafe, mixed] = await Promise.all([analyse(CAFE_LOGO_REQUEST), analyse(text)]);

  const fixture = {
    promptVersion: PROMPT_VERSION,
    model,
    cafe: { request: CAFE_LOGO_REQUEST, analysis: cafe },
    mixed: { engine: voice.engine, seconds: VOICE_SECONDS, parts, request: text, analysis: mixed },
  };
  writeFileSync(join(process.cwd(), "src/lib/demo-fixtures.json"), `${JSON.stringify(fixture, null, 2)}\n`);

  const print = (name: string, a: AnalyzeResponse) => {
    console.log(`\n${name}: ${a.projectType?.type}, ${a.resolution.num} of ${a.resolution.den} settled, review ${a.meta.reviewStatus}`);
    for (const i of a.items) console.log(`  ${i.status.padEnd(10)} ${i.decision.padEnd(16)} ${i.sentenceId} “${i.quote}” · ${i.reasons.join("; ")}`);
    console.log(`  questions: ${a.questions.map((q) => q.text).join(" | ")}`);
  };
  print("Café logo", cafe);
  print("Mixed conversation", { ...mixed, sentences: labelSentences(mixed.sentences, conversationText(buildConversation(parts)).spans) });
  console.log(`\nVoice note by ${voice.engine}. ${parts.length} parts.`);
}

main().catch((error: unknown) => {
  // The message only: never the key or a raw provider payload.
  console.error("Failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
