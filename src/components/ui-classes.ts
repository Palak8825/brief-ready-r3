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
/** The panel that slides in at the right of an open brief (wide screens). While "Ask your brief" is docked there, it lies over Ask, which is back when the panel closes. */
export const slidePanel =
  "slide-in sticky top-[76px] flex max-h-[calc(100dvh-84px)] min-w-0 flex-col gap-3 self-start overflow-y-auto [scrollbar-width:thin] in-data-docked:fixed in-data-docked:top-[65px] in-data-docked:right-0 in-data-docked:bottom-0 in-data-docked:z-[51] in-data-docked:max-h-none in-data-docked:w-[380px] in-data-docked:border-l in-data-docked:border-line in-data-docked:bg-paper in-data-docked:p-3 print:hidden";
/** The page beside that panel. */
export const besidePanel = "grid-cols-[minmax(0,1fr)_300px] in-data-docked:grid-cols-[minmax(0,1fr)]";
/** The serif title at the top of a page. */
export const pageTitle = "font-serif font-normal tracking-[-0.02em] text-ink";

/** A row of the left rail: the stages of a brief, and My briefs. */
export const railRow = "relative flex min-h-11 w-full items-center gap-2 rounded-[10px] px-2 text-left text-sm font-medium in-data-mini:justify-center in-data-mini:px-0 pointer-fine:min-h-10";
export const railTint = (here: boolean, done = false) => (here ? "bg-selected text-ink" : `${done ? "text-body" : "text-muted"} hover:bg-field hover:text-ink`);
/** Anything in the rail that isn't a stage: a little lower, so the whole rail fits a laptop. */
export const railLink = "relative flex min-h-11 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[13px] font-medium in-data-mini:justify-center in-data-mini:px-0 pointer-fine:min-h-9";
/** The tools of a brief: smaller than its stages, so they are never read as steps. */
export const railTool = "relative flex min-h-11 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[13px] font-medium in-data-mini:justify-center in-data-mini:px-0 pointer-fine:min-h-8";
/** "This brief", "Workspace": what a group of the rail holds. */
export const railGroup = "px-2 pt-1 pb-0.5 text-xs font-semibold tracking-[0.04em] text-muted in-data-mini:sr-only";
/** The words of a rail row. In the strip (data-mini) only the icon shows; the words stay for screen readers, and the row's title says them on hover. */
export const railText = "flex-1 in-data-mini:sr-only";
/** A row's count: at its end, or on the icon's corner in the strip. */
export const railCount = "in-data-mini:absolute in-data-mini:top-0 in-data-mini:right-0";
