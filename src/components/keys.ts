/**
 * Typing, a dialog, the guided tour or the Ask panel: single keys belong to them.
 * A one-time hint doesn't count.
 */
export const keysTaken = (el: Element | null) =>
  !!el?.closest("input, textarea, select, [contenteditable], [data-ask-panel]") || !!document.querySelector("dialog[open], .driver-popover:not(.br-hint)");

/** A key pressed on its own, for the page and not for a browser shortcut. */
export const plainKey = (e: KeyboardEvent) => !(e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey);
