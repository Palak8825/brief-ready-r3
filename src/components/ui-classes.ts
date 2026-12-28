/**
 * Shared look: buttons, cards, labels, as plain strings. Apart from ui.tsx, so a page rendered on the server
 * (the trust report) can use them too.
 * Targets are 44px tall on touch, a little smaller with a mouse.
 */

export const btnPrimary =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-ink bg-ink px-4 text-[15px] font-semibold text-white hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-40 pointer-fine:min-h-9";
export const btnSecondary =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-white px-4 text-[15px] font-medium text-ink hover:bg-field disabled:cursor-not-allowed disabled:opacity-40 pointer-fine:min-h-9";
/** Small text button for row actions (Edit, Hide, Remove). */
export const btnQuiet =
  "inline-flex min-h-11 items-center rounded-full px-2 text-sm font-medium text-ink underline-offset-4 hover:underline pointer-fine:min-h-7";
/** The same, in the muted colour (Hide, Remove, Delete). */
export const btnMuted =
  "inline-flex min-h-11 items-center rounded-full px-2 text-sm font-medium text-muted underline-offset-4 hover:text-ink hover:underline pointer-fine:min-h-7";
/** Small capitals over a card or a field. */
/** A message at the bottom of the screen, above the main action's bar where there is one (--bar, set in BriefApp). */
export const toastPlace =
  "fixed bottom-[calc(var(--bar,0rem)+1.5rem)] left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full bg-ink px-4 py-3 text-[15px] font-medium text-paper shadow-lg empty:hidden lg:right-5 lg:left-auto lg:translate-x-0 print:hidden";
export const monoLabel = "text-xs font-semibold tracking-[0.04em] uppercase";
/** A card on the canvas. */
export const card = "rounded-xl border border-line bg-white";
/** The serif title at the top of a page. */
export const pageTitle = "font-serif font-normal tracking-[-0.02em] text-ink";

/** A row of the left rail: the stages of a brief, and My briefs. */
export const railRow = "flex min-h-11 w-full items-center gap-3 rounded-[10px] px-2.5 text-left text-[15px] font-medium";
export const railTint = (here: boolean, done = false) => (here ? "bg-selected text-ink" : `${done ? "text-body" : "text-muted"} hover:bg-field hover:text-ink`);
/** Anything in the rail that isn't a stage: a little lower, so the whole rail fits a laptop. */
export const railLink = `${railRow} pointer-fine:min-h-9`;
/** The tools of a brief: smaller than its stages, so they are never read as steps. */
export const railTool = "flex min-h-11 w-full items-center gap-3 rounded-[10px] px-2.5 text-left text-[13px] font-medium pointer-fine:min-h-8";
/** "This brief", "Workspace": what a group of the rail holds. */
export const railGroup = "px-2.5 pt-1 pb-0.5 text-xs font-semibold tracking-[0.04em] text-muted";
