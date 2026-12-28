"use client";

import { useState } from "react";
import { btnQuiet } from "@/components/ui";

/** Chat bubbles or the plain list of lines: one choice, for every conversation in this browser. */
export type ChatViewKind = "chat" | "list";
const KEY = "briefready:chat-view";

export function useChatView(): [ChatViewKind, (v: ChatViewKind) => void] {
  const [view, setView] = useState<ChatViewKind>(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(KEY) === "list" ? "list" : "chat";
    } catch {
      return "chat";
    }
  });
  return [
    view,
    (v) => {
      setView(v);
      try {
        window.localStorage.setItem(KEY, v);
      } catch {
        // Not remembered; nothing else to do.
      }
    },
  ];
}

export function ChatViewToggle({ view, onChange }: { view: ChatViewKind; onChange: (v: ChatViewKind) => void }) {
  return (
    <button type="button" data-chat-view={view} className={`${btnQuiet} text-sm`} onClick={() => onChange(view === "chat" ? "list" : "chat")}>
      {view === "chat" ? "List view" : "Chat view"}
    </button>
  );
}

/** Client on the left, you on the right. */
export const bubble = (you: boolean) =>
  `min-w-0 rounded-2xl px-3.5 py-2 ${you ? "rounded-br-[5px] bg-missing-bg text-missing-fg" : "rounded-bl-[5px] border border-line bg-field text-ink"}`;

const BARS = [6, 11, 16, 9, 14, 20, 12, 7, 15, 22, 17, 10, 13, 19, 8, 12, 18, 11, 6, 14, 9, 16, 12, 7, 10, 15, 8, 5];

/** A voice note's shape. The same for every note: it marks the bubble, it doesn't measure the sound. */
export function Waveform() {
  return (
    <svg aria-hidden data-waveform viewBox="0 0 112 24" className="h-6 w-28 shrink-0 text-muted" fill="currentColor">
      {BARS.map((h, i) => (
        <rect key={i} x={i * 4} y={(24 - h) / 2} width="2" height={h} rx="1" />
      ))}
    </svg>
  );
}
