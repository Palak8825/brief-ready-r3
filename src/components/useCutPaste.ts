"use client";

import { useState, type ClipboardEvent } from "react";
import { cutPaste } from "@/lib/cut-paste";

/** A paste that is too long is cut at a word, and `cut` says so until the box is emptied or a paste fits. */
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
  return { cut: cut && text.length > 0, onPaste };
}
