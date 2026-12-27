import { useEffect, useEffectEvent, useState } from "react";

const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");

/**
 * Files dragged from the computer onto the page. True while they are over it.
 * The whole page takes them: a drop that just misses the box would otherwise
 * open the file and leave the page.
 */
export function useFileDrop(onFiles: (files: File[]) => void, enabled: boolean): boolean {
  const [over, setOver] = useState(false);
  const drop = useEffectEvent((files: File[]) => enabled && files.length > 0 && onFiles(files));
  useEffect(() => {
    // Entering a child fires before leaving its parent: count both.
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setOver(false);
    };
    const move = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const end = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      drop([...(e.dataTransfer?.files ?? [])]);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", move);
    window.addEventListener("drop", end);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", move);
      window.removeEventListener("drop", end);
    };
  }, []);
  return over && enabled;
}
