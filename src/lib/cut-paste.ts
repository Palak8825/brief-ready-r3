/**
 * A paste longer than the box holds: keep the beginning, cut at a word, and
 * say so. Left to the browser, `maxLength` drops the rest in silence, often in
 * the middle of a word. Null when the paste fits (the browser does it).
 */
export function cutPaste(value: string, start: number, end: number, pasted: string, max: number): { text: string; caret: number } | null {
  if (value.length - (end - start) + pasted.length <= max) return null;
  const room = Math.max(0, max - (value.length - (end - start)));
  let kept = pasted.slice(0, room);
  // In the middle of a word: back to the space before it (unless that would drop a long stretch without spaces).
  if (room > 0 && /\S/.test(pasted[room]) && /\S$/.test(kept)) {
    const word = /\S+$/.exec(kept)!;
    if (word[0].length <= 60 && word.index > 0) kept = kept.slice(0, word.index).trimEnd();
  }
  return { text: value.slice(0, start) + kept + value.slice(end), caret: start + kept.length };
}
