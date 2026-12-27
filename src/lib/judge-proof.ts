import caseFile from "../../docs/eval/results-labels.json";
import resultFile from "../../docs/eval/results.json";
import { measures, type EvalCase, type EvalRun } from "./eval-score";
import { proofPoints } from "./judge-demo";

/**
 * The judges' proof strip, computed from the same saved run and by the same
 * code as the trust report, so the two pages can't disagree. Read on the
 * server only: the run file never reaches the browser.
 */
export function judgeProof() {
  const { scores, table } = measures(caseFile.cases as unknown as EvalCase[], resultFile as unknown as EvalRun);
  // "3 of 3 (100%)" → "3 of 3"
  return proofPoints({ messages: scores.length, injection: table.find((m) => m.key === "injection")!.result.replace(/\s*\(.*$/, "") });
}
