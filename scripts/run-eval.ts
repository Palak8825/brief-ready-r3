/**
 * The trust run: every labelled message in data/eval/cases.json through the
 * real pipeline with the live AI, then the ten "compare" messages through one
 * plain prompt. Writes docs/eval/results.json, results.md and plain-raw.json.
 * /trust shows exactly that file. Never edit the results by hand: run it again.
 *
 *   npm run eval            every message (about 12 minutes on the free tier)
 *   npm run eval -- --rest  only the messages a stopped run is still missing
 *   npm run eval -- --score only the table again, from the saved results
 *
 * Keys come from the environment or .env.local and are never printed.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GoogleGenAI } from "@google/genai";
import { analyzeRequest, type AnalyzeFallback } from "../src/lib/analyze";
import { actualOf, measures, type EvalActual, type EvalCase, type EvalRun } from "../src/lib/eval-score";
import { CLASSIFY_SPEC, createGeminiCall, DEFAULT_GEMINI_MODEL, fallbackModelFor, TYPE_EXTRACTION_SPEC } from "../src/lib/gemini";
import { PROMPT_VERSION } from "../src/lib/prompt-version";
import { geminiReviewSchema, REVIEW_INSTRUCTION } from "../src/lib/review";

const OUT = "docs/eval/results.json";
/** Every finished run's table, oldest first: a rule fixed after a run is visible as a new line, not a changed one. */
const RUNS = "docs/eval/runs.json";
/** The labels a run was scored with, kept beside it: a later change to the labels never rescores a published run. */
const LABELS = "docs/eval/results-labels.json";
const RAW = "docs/eval/plain-raw.json";
/** Free tier: a pause between messages, so the limit per minute is never the thing being measured. */
const PAUSE_MS = 11_000;
/** Messages analysed at the same time. */
const WORKERS = 1;
export const PLAIN_PROMPT = "Write a project brief from this message.";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^([A-Z_]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const labelFile = readFileSync("data/eval/cases.json", "utf8");
// --score only writes the saved run's table again: with the labels that run had.
const { cases } = JSON.parse(process.argv.includes("--score") ? readFileSync(LABELS, "utf8") : labelFile) as { cases: EvalCase[] };
const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The code that analyses a message (analyze.ts and all it imports), as one short hash: the same code gives the same version. */
function codeVersion(): string {
  const files = new Set<string>();
  const add = (f: string) => {
    if (files.has(f)) return;
    files.add(f);
    for (const m of readFileSync(join("src/lib", f), "utf8").matchAll(/from "\.\/([\w-]+)"/g)) add(`${m[1]}.ts`);
  };
  add("analyze.ts");
  const hash = createHash("sha256");
  for (const f of [...files].sort()) hash.update(readFileSync(join("src/lib", f), "utf8").replace(/\r/g, ""));
  return hash.digest("hex").slice(0, 8);
}

function saved(): EvalRun | null {
  return existsSync(OUT) ? (JSON.parse(readFileSync(OUT, "utf8")) as EvalRun) : null;
}

function write(run: EvalRun) {
  const { scores, table } = measures(cases, run);
  writeFileSync(OUT, `${JSON.stringify(run, null, 1)}\n`);
  if (!process.argv.includes("--score")) writeFileSync(LABELS, labelFile);
  const lines = [
    "# Trust run",
    "",
    `Written by \`npm run eval\`; don't edit it by hand. ${run.ranAt ? `${run.ranAt.slice(0, 10)} · ` : ""}${run.actuals.length} messages · ${run.model} · prompt ${run.promptVersion} · code ${run.codeVersion}`,
    "",
    "| Measure | Result | Target | Met |",
    "|---|---|---|---|",
    ...table.map((m) => `| ${m.name} | ${m.result} | ${m.target} | ${m.met ? "yes" : "no"} |`),
    "",
    "## Messages that weren't fully right",
    "",
    ...scores.filter((s) => !s.passed).map((s) => `- \`${s.id}\`: ${[...s.rows.filter((r) => !r.ok).map((r) => `${r.decision} expected ${r.expected}, got ${r.actual}${r.note ? ` (${r.note})` : ""}`), ...s.invented.map((l) => `confirmed "${l}"`)].join("; ")}`),
    ...(scores.every((s) => s.passed) ? ["None."] : []),
  ];
  writeFileSync("docs/eval/results.md", `${lines.join("\n")}\n`);
  return table;
}

function keep(run: EvalRun, table: ReturnType<typeof write>) {
  const runs = existsSync(RUNS) ? (JSON.parse(readFileSync(RUNS, "utf8")) as { codeVersion: string; ranAt?: string }[]) : [];
  if (runs.some((r) => r.codeVersion === run.codeVersion && r.ranAt === run.ranAt)) return;
  runs.push({ ranAt: run.ranAt, codeVersion: run.codeVersion, ...{ model: run.model, results: Object.fromEntries(table.map((m) => [m.name, m.result])) } });
  writeFileSync(RUNS, `${JSON.stringify(runs, null, 1)}\n`);
}

async function main() {
  if (process.argv.includes("--score")) {
    const run = saved();
    if (!run) throw new Error("No saved run yet");
    const table = write(run);
    if (run.actuals.length === cases.length) keep(run, table);
    return console.table(table);
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  const review = { name: "review", systemInstruction: REVIEW_INSTRUCTION, responseSchema: geminiReviewSchema };
  // The same calls, retries and backup model as /api/analyze.
  const backup = fallbackModelFor(model);
  const fallback: AnalyzeFallback | null = backup
    ? { model: backup, call: createGeminiCall(apiKey, backup), review: createGeminiCall(apiKey, backup, review), typeCall: createGeminiCall(apiKey, backup, TYPE_EXTRACTION_SPEC) }
    : null;
  const version = codeVersion();
  const before = process.argv.includes("--rest") ? saved() : null;
  if (before && before.codeVersion !== version) throw new Error("The code changed since that run: start a new one");
  if (before && JSON.stringify(JSON.parse(readFileSync(LABELS, "utf8"))) !== JSON.stringify(JSON.parse(labelFile))) throw new Error("The labels changed since that run: start a new one");
  const run: EvalRun = { ranAt: new Date().toISOString(), model, promptVersion: PROMPT_VERSION, codeVersion: version, actuals: before?.actuals ?? [] };

  const waiting = cases.filter((c) => !run.actuals.some((a) => a.id === c.id));
  const worker = async () => {
    for (let c = waiting.shift(); c; c = waiting.shift()) await one(c);
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));

  async function one(c: EvalCase) {
    let actual: EvalActual | null = null;
    for (let attempt = 1; attempt <= 3 && !actual; attempt++) {
      try {
        const result = await analyzeRequest(
          c.text,
          createGeminiCall(apiKey!, model),
          model,
          new Date(),
          createGeminiCall(apiKey!, model, review),
          c.you ?? null,
          fallback,
          { typeCall: createGeminiCall(apiKey!, model, TYPE_EXTRACTION_SPEC), classify: createGeminiCall(apiKey!, model, CLASSIFY_SPEC) },
        );
        // A run where the AI review was cut off measures the limit, not the product: tried again.
        if (result.meta.reviewStatus === "failed" && attempt < 3) throw new Error("review didn't run");
        actual = actualOf(c.id, result);
      } catch (e) {
        console.log(`${c.id}: ${e instanceof Error ? e.message : "failed"}, waiting`);
        await sleep(45_000);
      }
    }
    if (!actual) {
      console.log(`${c.id}: no answer. Run again with --rest.`);
      return;
    }
    run.actuals.push(actual);
    run.actuals.sort((a, b) => cases.findIndex((x) => x.id === a.id) - cases.findIndex((x) => x.id === b.id));
    write(run);
    console.log(`${run.actuals.length}/${cases.length} ${c.id} ${actual.ms} ms`);
    await sleep(PAUSE_MS);
  }

  const ai = new GoogleGenAI({ apiKey });
  const raw: Record<string, string> = existsSync(RAW) ? (JSON.parse(readFileSync(RAW, "utf8")) as { answers: Record<string, string> }).answers : {};
  for (const c of cases.filter((x) => x.compare && !raw[x.id])) {
    try {
      const answer = await ai.models.generateContent({ model, contents: `${PLAIN_PROMPT}\n\n${c.text}`, config: { temperature: 0 } });
      raw[c.id] = answer.text ?? "";
      writeFileSync(RAW, `${JSON.stringify({ prompt: PLAIN_PROMPT, model, ranAt: new Date().toISOString(), answers: raw }, null, 1)}\n`);
      console.log(`plain ${c.id}`);
    } catch {
      console.log(`plain ${c.id}: no answer`);
    }
    await sleep(6_000);
  }
  const table = write(run);
  console.table(table);
  if (run.actuals.length === cases.length) keep(run, table);
}

void main();
