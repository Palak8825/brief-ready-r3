"use client";

import { BUSINESS_NAMES, detectionReason, PROJECT_TYPE_NAMES, PROJECT_TYPES, typeOf, type ProjectType } from "@/lib/project-type";
import type { AnalyzeResponse } from "@/lib/types";

/** Why this checklist, and the business: "Detected from “website” · Business: Bakery". */
export function DetectedLine({ result }: { result: AnalyzeResponse }) {
  return (
    <>
      {detectionReason(result.projectType)}
      {result.business && typeOf(result) === "website" && ` · Business: ${BUSINESS_NAMES[result.business.type]}`}
    </>
  );
}

/**
 * "Checklist: Website · change": which checklist the brief uses. Changing it
 * re-runs the code steps only (checklist and questions); the client's evidence
 * and the AI's reading are untouched.
 */
export function ChecklistBar({ result, onChange }: { result: AnalyzeResponse; onChange?: (type: ProjectType) => void }) {
  const type = typeOf(result);
  return (
    <div data-checklist-bar className="flex items-center gap-x-1 px-2 text-sm whitespace-nowrap text-muted">
      <span>Checklist: {PROJECT_TYPE_NAMES[type]}</span>
      <span className="sr-only">
        <DetectedLine result={result} />
      </span>
      {onChange && (
        <>
          <span aria-hidden>·</span>
          {/* The select lies over the word "change": the whole word opens the native list. */}
          <label className="relative inline-flex min-h-11 items-center rounded-sm text-ink underline underline-offset-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink pointer-fine:min-h-9">
            <span aria-hidden>change</span>
            <select
              aria-label="Change the checklist"
              value={type}
              onChange={(e) => onChange(e.target.value as ProjectType)}
              className="absolute inset-0 w-full cursor-pointer text-base text-ink opacity-0"
            >
              {PROJECT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {PROJECT_TYPE_NAMES[t]}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
    </div>
  );
}
