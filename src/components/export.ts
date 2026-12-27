"use client";

import { briefFileName, briefPrintTitle } from "@/lib/export";

/** Browser only: saves text as a file through a temporary download link. */
export function downloadText(fileName: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** The brief as Markdown. */
export const downloadMarkdown = (project: string, markdown: string) => downloadText(briefFileName(project), markdown, "text/markdown");

/**
 * Browser only: opens the print dialog ("Save as PDF"). The print stylesheet
 * shows the brief alone; the page title becomes the suggested file name.
 */
export function printBrief(project: string): void {
  const title = document.title;
  document.title = briefPrintTitle(project);
  window.addEventListener("afterprint", () => (document.title = title), { once: true });
  window.print();
}
