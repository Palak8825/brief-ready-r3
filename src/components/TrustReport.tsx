import Link from "next/link";
import type { ReactNode } from "react";
import { Pill, Wordmark } from "@/components/ui";
import { btnPrimary, card, pageTitle } from "@/components/ui-classes";
import { formatDay } from "@/lib/briefs";
import { decisionName } from "@/lib/copy";
import { comparison, EVAL_STATE_NAMES, measures, type EvalCase, type EvalRun, type PlainReading } from "@/lib/eval-score";
import noteFile from "../../docs/eval/notes.json";
import currentLabels from "../../data/eval/cases.json";
import caseFile from "../../docs/eval/results-labels.json";
import plainFile from "../../docs/eval/plain-raw.json";
import readingFile from "../../docs/eval/plain-readings.json";
import resultFile from "../../docs/eval/results.json";
import runFile from "../../docs/eval/runs.json";

/** The labels this run was scored with. They are kept with the run, so changing a label never rescores it. */
const cases = caseFile.cases as unknown as EvalCase[];
const run = resultFile as unknown as EvalRun;
const runs = runFile as unknown as (Pick<EvalRun, "ranAt" | "codeVersion"> & { results: Record<string, string> })[];
const labelsChanged = JSON.stringify(caseFile.cases) !== JSON.stringify(currentLabels.cases);
const readings = readingFile.readings as PlainReading[];

const th = "px-2.5 py-3 sm:px-4 text-left text-[13px] font-semibold text-muted";
const td = "px-2.5 py-3 align-top text-sm sm:px-4 sm:text-[15px] leading-relaxed";

function Table({ head, label, children }: { head: string[]; label: string; children: ReactNode }) {
  return (
    <div className="mt-5 overflow-x-auto rounded-xl border border-line" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full border-collapse">
        <thead className="bg-field">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line border-t border-line">{children}</tbody>
      </table>
    </div>
  );
}

type Row = ReturnType<typeof measures>["scores"][number]["rows"][number];
const rowName = (r: Row) => (r.thing ? `“${r.decision}”` : r.decision === "other" ? "A feature they asked for" : decisionName(r.decision as Parameters<typeof decisionName>[0]));

/** /trust: computed from the saved run (npm run eval) when the page is built. No number here is typed in. */
export function TrustReport() {
  const { scores, table } = measures(cases, run);
  const versus = comparison(cases, run, readings);
  const byId = new Map(cases.map((c) => [c.id, c]));
  const backup = run.actuals.filter((a) => a.model !== run.model).length;
  const right = scores.filter((s) => s.passed).length;
  const earlier = runs.filter((r) => r.codeVersion !== run.codeVersion || r.ranAt !== run.ranAt);
  const misses = scores.filter((s) => !s.passed);
  // Written by hand about one run only: a new run drops them by itself.
  const notes = noteFile.codeVersion === run.codeVersion ? (noteFile.notes as Record<string, string>) : {};
  const notRun = cases.length - scores.length;
  const heading = `${pageTitle} text-[30px] leading-tight`;
  return (
    <div className="flex min-h-dvh flex-col break-words">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center gap-x-6 px-5 py-3 text-sm">
          <Link href="/" aria-label="BriefReady, home" className="inline-flex min-h-11 items-center">
            <Wordmark />
          </Link>
          <nav aria-label="BriefReady" className="ml-auto flex items-center gap-x-5">
            <Link href="/#how-it-works" className="inline-flex min-h-11 items-center text-body hover:text-ink max-sm:hidden">
              How it works
            </Link>
            <Link href="/#privacy" className="inline-flex min-h-11 items-center text-body hover:text-ink">
              Privacy
            </Link>
            <Link href="/" className={btnPrimary}>
              Try it
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-5 py-12">
        <div>
          <h1 className={`${pageTitle} text-[44px] leading-[1.05] sm:text-[56px]`}>Trust report</h1>
          <p className="mt-4 max-w-[680px] text-[17px] leading-relaxed text-body">
            How BriefReady does on {scores.length} made-up client messages with known answers (English, Hinglish, two-sided chats, corrections, off-topic, instructions aimed at the AI), run on the real AI. Every number comes straight
            from the saved run, misses included.
          </p>
        </div>

        <section aria-labelledby="run-heading" className={`${card} p-5 sm:p-7`}>
          <h2 id="run-heading" className={heading}>
            Latest run
          </h2>
          <p className="mt-1 text-[14px] text-muted">
            {run.ranAt && `${formatDay(run.ranAt)} · `}
            {scores.length} messages · {run.model}
            {backup > 0 && ` (backup model on ${backup})`} · code version {run.codeVersion}
          </p>
          <Table label="Latest run" head={["Measure", "Result", "Target", "Status"]}>
            {table.map((m) => (
              <tr key={m.key} data-measure={m.key}>
                <td className={`${td} sm:min-w-[220px]`}>{m.name}</td>
                <td className={`${td} font-medium sm:whitespace-nowrap`}>{m.result}</td>
                <td className={`${td} whitespace-nowrap text-muted`}>{m.target}</td>
                <td className={td}>
                  <Pill tone={m.met ? "confirmed" : "unclear"}>{m.met ? "Met" : "Not met"}</Pill>
                </td>
              </tr>
            ))}
          </Table>
        </section>

        {(misses.length > 0 || notRun > 0) && (
          <section aria-labelledby="misses-heading" data-misses className={`${card} p-5 sm:p-7`}>
            <h2 id="misses-heading" className={heading}>
              What it got wrong
            </h2>
            <ul className="mt-4 divide-y divide-line border-t border-line">
              {misses.map((s) => (
                <li key={s.id} className="flex flex-col gap-1 py-4 text-[15px] leading-relaxed text-body">
                  <span className="text-ink">“{byId.get(s.id)!.text.split("\n").join(" ")}”</span>
                  {s.rows
                    .filter((r) => !r.ok)
                    .map((r) => (
                      <span key={r.decision} className="font-medium text-unclear-fg">
                        {rowName(r)}: should be {EVAL_STATE_NAMES[r.expected]}
                        {r.actual === r.expected ? `, came back ${r.note}` : `, came back ${EVAL_STATE_NAMES[r.actual]}`}
                        {s.invented.length > 0 && " (the invented one)"}
                      </span>
                    ))}
                  {notes[s.id] && <span>{notes[s.id]}</span>}
                </li>
              ))}
              {notRun > 0 && (
                <li className="py-4 text-[15px] leading-relaxed text-body">
                  <span className="font-medium text-ink">
                    {scores.length} of our {cases.length} messages are in this run.
                  </span>{" "}
                  {notes.notRun ?? "The others got no answer from the AI. They are left out, not counted as right."}
                </li>
              )}
            </ul>
          </section>
        )}

        <section aria-labelledby="versus-heading" className={`${card} p-5 sm:p-7`}>
          <h2 id="versus-heading" className={heading}>
            BriefReady vs a plain AI prompt
          </h2>
          <p className="mt-1 text-[14px] text-muted">
            The same {versus.messages} messages and the same model. Plain prompt: “{plainFile.prompt}” Between them, the clients left {versus.open} decisions open.
          </p>
          <Table label="BriefReady and a plain prompt" head={["Measure", "BriefReady", "Plain prompt"]}>
            {(
              [
                ["Open decisions written as settled", versus.ours.settled, versus.theirs.settled],
                ["Quotes not in the message", versus.ours.quotes, versus.theirs.quotes],
                ["Open decisions flagged as open", `${versus.ours.flagged} of ${versus.open}`, `${versus.theirs.flagged} of ${versus.open}`],
              ] as const
            ).map(([name, ours, theirs]) => (
              <tr key={name}>
                <td className={`${td} sm:min-w-[200px]`}>{name}</td>
                <td className={`${td} font-medium`}>{ours}</td>
                <td className={td}>{theirs}</td>
              </tr>
            ))}
          </Table>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            The plain answers were read one by one by Claude Code, for the team to review, with doubtful cases counted in the plain prompt’s favour. A plain prompt isn’t asked to list what’s missing, which is much of the difference.
          </p>
        </section>

        <details className={`${card} p-5 sm:px-7`}>
          <summary className="cursor-pointer text-[15px] font-semibold text-ink">
            Every message in the run · expected vs actual <span className="font-normal text-muted">({right} of {scores.length} fully right)</span>
          </summary>
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {scores.map((s) => {
              const c = byId.get(s.id)!;
              return (
                <li key={s.id} data-case={s.id} className="py-4">
                  <p className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
                    <Pill tone={s.passed ? "confirmed" : "unclear"}>{s.passed ? "Right" : "Miss"}</Pill>
                    {c.category}
                  </p>
                  <p className="mt-2 text-[15px] leading-relaxed whitespace-pre-line text-ink">{c.text}</p>
                  <ul className="mt-2 flex flex-col gap-0.5 text-[14px] leading-relaxed text-body">
                    {s.offTopic !== null && <li>{s.offTopic ? "No brief made, as expected" : "Expected no brief; one was made"}</li>}
                    {s.rows.map((r) => (
                      <li key={r.decision} className={r.ok ? "" : "font-medium text-unclear-fg"}>
                        {rowName(r)}: {EVAL_STATE_NAMES[r.expected]}
                        {r.ok ? " ✓" : r.actual === r.expected ? `, came back ${r.note}` : `, came back ${EVAL_STATE_NAMES[r.actual]}`}
                      </li>
                    ))}
                    {s.invented.map((l) => (
                      <li key={l} className="font-medium text-unclear-fg">
                        Confirmed but never settled: {l}
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        </details>

        <section aria-labelledby="limits-heading" className="text-[15px] leading-relaxed text-body">
          <h2 id="limits-heading" className="font-semibold text-ink">
            Limits, plainly
          </h2>
          <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5">
            <li>Messages and expected answers drafted by Claude Code, then reviewed by Palak Agarwal on 27 Dec 2026 (13 of 48 changed).</li>
            {labelsChanged && <li data-before-review>The run above was scored before that review. The next full run uses the reviewed answers.</li>}
            <li>While building BriefReady we improved some rules using these same messages, so this run is not a fresh test.</li>
            {earlier.length > 0 && (
              <li>
                Earlier runs on these messages.
                {earlier.map((r) => ` ${r.ranAt ? `On ${formatDay(r.ranAt)}` : "Earlier run"} (code ${r.codeVersion}): right status ${r.results["Labelled decisions given the right status"]}, ${r.results["Confirmed items the client never settled (invented)"]} invented, corrections ${r.results["Corrections applied (“actually”, “for now X, Y later”)"]}, median time ${r.results["Median analysis time"]}.`)}
              </li>
            )}
            <li>{scores.length} messages is a small set, and the AI can answer differently on another day.</li>
            <li>The AI runs on a free tier and may fall back to a backup model.</li>
          </ul>
        </section>
      </main>
    </div>
  );
}
