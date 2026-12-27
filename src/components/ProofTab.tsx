"use client";

import Link from "next/link";
import { useState } from "react";
import { btnPrimary, card, Pill, type Tone } from "@/components/ui";
import { PROOF_CASES, type CaseResult } from "@/lib/proof-cases";
import type { CheckResult } from "@/lib/proof-checks";

const TONE: Record<CaseResult, Tone> = { Pass: "confirmed", Fixed: "confirmed", Partly: "unclear", "Not fixed": "out", "Not tested": "missing" };

const th = "px-4 py-3 text-left text-[13px] font-semibold text-muted";
const td = "px-4 py-3 align-top text-[15px] leading-relaxed text-body";
/** On a phone each row is a small card, and each cell says what it is. */
const row = "block border-t border-line py-2 md:table-row md:py-0";
const cell = `${td} block py-1 md:table-cell md:py-3`;
const small = "mr-1.5 text-[13px] font-semibold text-muted md:hidden";

/** "Pass 11 · Fixed 2 · …", in the table's own order. */
const tally = () => {
  const counts = new Map<CaseResult, number>();
  for (const c of PROOF_CASES) counts.set(c.result, (counts.get(c.result) ?? 0) + 1);
  return [...counts].map(([result, n]) => `${n} ${result.toLowerCase()}`).join(" · ");
};

/** The judges' Proof tab: our rules run live in this browser, and the cases we tested, misses included. */
export function ProofTab() {
  return (
    <div data-proof-tab className="flex flex-col gap-12">
      <LiveChecks />
      <section aria-labelledby="cases-heading" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="cases-heading" className="text-xl font-semibold text-ink">
            Cases we tested
          </h2>
          <p className="max-w-3xl text-[15px] leading-relaxed text-body">
            {PROOF_CASES.length} cases from our test notes: {tally()}. Misses are included. The table shows our notes; it isn’t run again here.
          </p>
        </div>
        <div className={`${card} overflow-hidden`}>
          <table className="block w-full border-collapse md:table">
            <thead className="hidden bg-field md:table-header-group">
              <tr>
                {["Case", "Input", "Expected", "Result"].map((h) => (
                  <th key={h} scope="col" className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="block md:table-row-group">
              {PROOF_CASES.map((c) => (
                <tr key={c.name} data-proof-case className={row}>
                  <td className={`${cell} md:w-[20%]`}>
                    <span className="block text-[13px] text-muted">{c.area}</span>
                    <span className="font-medium text-ink">{c.name}</span>
                  </td>
                  <td className={`${cell} md:w-[25%]`}>
                    <span className={small}>Input</span>
                    {c.input}
                  </td>
                  <td className={`${cell} md:w-[22%]`}>
                    <span className={small}>Expected</span>
                    {c.expected}
                  </td>
                  <td className={cell}>
                    <span className="mr-2 inline-block">
                      <Pill tone={TONE[c.result]}>{c.result}</Pill>
                    </span>
                    {c.got}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[15px] text-body">
          How often the AI itself is right is measured apart, on labelled messages:{" "}
          <Link href="/trust" prefetch={false} className="font-medium text-ink underline underline-offset-4">
            Trust report
          </Link>
          .
        </p>
      </section>
    </div>
  );
}

function LiveChecks() {
  const [state, setState] = useState<{ results: CheckResult[]; ms: number; at: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run() {
    setBusy(true);
    setFailed(false);
    try {
      const { runProofChecks } = await import("@/lib/proof-checks");
      const from = performance.now();
      const results = runProofChecks();
      setState({ results, ms: Math.max(1, Math.round(performance.now() - from)), at: new Date().toLocaleTimeString() });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const passed = state?.results.filter((r) => r.ok).length ?? 0;
  const groups = [...new Set(state?.results.map((r) => r.group))];
  return (
    <section aria-labelledby="checks-heading" className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 id="checks-heading" className="text-xl font-semibold text-ink">
          Run our rules yourself
        </h2>
        <p className="max-w-3xl text-[15px] leading-relaxed text-body">
          The rules that decide what counts as the client’s word are plain code. This runs them now, in your browser, on built-in cases. No AI and no server call. Where a rule checks an AI answer, we wrote that answer, often a wrong one on
          purpose.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" data-run-checks className={btnPrimary} disabled={busy} onClick={() => void run()}>
          {busy ? "Running…" : state ? "Run again" : "Run checks"}
        </button>
        <p role="status" className="text-[15px] text-body">
          {failed && "The checks couldn’t load. Check your connection and try again."}
          {!failed && state && (
            <>
              <strong className="font-semibold text-ink">
                {passed} of {state.results.length} passed
              </strong>{" "}
              · {state.ms} ms · run at {state.at}
            </>
          )}
        </p>
      </div>
      {state && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {groups.map((g) => (
            <section key={g} aria-label={g} className={`${card} px-5 py-4`}>
              <h3 className="text-sm font-semibold text-muted">{g}</h3>
              <ul className="mt-1 divide-y divide-line-soft">
                {state.results
                  .filter((r) => r.group === g)
                  .map((r) => (
                    <li key={r.id} data-check={r.ok ? "pass" : "fail"} className="flex flex-col gap-0.5 py-3 text-[15px] leading-relaxed">
                      <span className="flex items-start justify-between gap-3">
                        <span className="font-medium text-ink">{r.name}</span>
                        <Pill tone={r.ok ? "confirmed" : "out"}>{r.ok ? "Pass" : "Fail"}</Pill>
                      </span>
                      <span className="text-muted">{r.input}</span>
                      {!r.ok && <span className="text-body">Expected: {r.expected}</span>}
                      <span className="text-body">Got: {r.got}</span>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
