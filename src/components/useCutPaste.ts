"use client";

import { useState, type ClipboardEvent } from "react";
import { cutPaste } from "@/lib/cut-paste";

/**
 * A text box with a limit that never cuts in silence. Pasted, dropped, dictated
 * or typed: what doesn't fit is left out at a word, and `cut` says so until
 * the box is emptied or a later change fits with room to spare.
 */
export function useCutPaste(text: string, max: number, setText: (text: string) => void) {
  const [cut, setCut] = useState(false);
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const box = e.currentTarget;
    const result = cutPaste(box.value, box.selectionStart, box.selectionEnd, e.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n"), max);
    setCut(result !== null);
    if (!result) return;
    e.preventDefault();
    setText(result.text);
    requestAnimationFrame(() => box.setSelectionRange(result.caret, result.caret));
  };
  const onChange = (next: string) => {
    if (next.length <= max) {
      // Fixing a word doesn't bring the rest back: the line stays until the text is clearly shorter.
      if (cut && next.length < max * 0.9) setCut(false);
      return setText(next);
    }
    setCut(true);
    // One more letter on a full box changes nothing; anything longer (a drop, dictation) keeps what fits.
    if (next.length - text.length > 1) setText(cutPaste("", 0, 0, next, max)!.text);
  };
  return { cut: cut && text.length > 0, onPaste, onChange };
}
