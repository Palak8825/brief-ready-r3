import { toPublicError } from "@/lib/analyze";
import { ASK_INSTRUCTION, askBrief, askRequestSchema, geminiAskSchema, type AskAnswer } from "@/lib/ask-answer";
import { createGeminiCall, DEFAULT_GEMINI_MODEL, fallbackModelFor } from "@/lib/gemini";
import { rateLimit } from "@/lib/rate-limit";
import { cacheKey, ResultCache } from "@/lib/result-cache";

// One model call, plus one retry, inside ASK_BUDGET_MS (20s).
export const maxDuration = 30;

/** The same question about the same brief within 24h: the same checked answer without a model call (per server instance). */
const cache = new ResultCache<AskAnswer>();

const refuse = (status: number, error: string) => Response.json({ error }, { status });

/** "Ask your brief". Reads only what is in the request, stores nothing, and returns only an answer code has checked. */
export async function POST(request: Request): Promise<Response> {
  const limited = rateLimit(request, "ask");
  if (limited) return limited;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse(400, "Request body must be JSON");
  }
  const parsed = askRequestSchema.safeParse(body);
  if (!parsed.success) return refuse(400, parsed.error.issues[0]?.message ?? "Invalid request");

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return refuse(500, "Server not configured");
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const spec = { name: "ask", systemInstruction: ASK_INSTRUCTION, responseSchema: geminiAskSchema };
  const fallbackModel = fallbackModelFor(model);

  try {
    const key = cacheKey({ kind: "ask", model, instruction: ASK_INSTRUCTION, ...parsed.data });
    // An answer that failed its checks isn't kept: asking again may word it properly.
    const { value } = await cache.getOrCompute(
      key,
      () => askBrief(parsed.data, createGeminiCall(apiKey, model, spec), fallbackModel ? createGeminiCall(apiKey, fallbackModel, spec) : null),
      (answer) => answer.kind !== "unverified",
    );
    return Response.json(value);
  } catch (error) {
    const publicError = toPublicError(error);
    // The error's message only: no question, no client words, no key.
    console.error("ask failed:", error instanceof Error ? error.message : "unknown error");
    return refuse(publicError.status, publicError.message);
  }
}
