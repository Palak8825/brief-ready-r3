"use client";

import { createContext, useContext, type ReactNode } from "react";
import { relabel, sourceLabel } from "@/lib/conversation";
import type { Sentence } from "@/lib/sentences";

/** The request's sentences and the replies', so any evidence chip can show "V1" / "SS2·L3" instead of its S-number. */
const SourceSentences = createContext<readonly Pick<Sentence, "id" | "source">[] | undefined>(undefined);

export function SourceLabels({ sentences, children }: { sentences: readonly Pick<Sentence, "id" | "source">[]; children: ReactNode }) {
  return <SourceSentences value={sentences}>{children}</SourceSentences>;
}

/** (id) → "V1" for a sentence from a voice note or screenshot, in the request or a reply; the id itself otherwise. */
export function useSourceLabel(): (id: string) => string {
  const sentences = useContext(SourceSentences);
  return (id) => sourceLabel(sentences, id);
}

/** App-written text ("Updated by the client in R1") with its source labels. */
export function useRelabel(): (text: string) => string {
  const sentences = useContext(SourceSentences);
  return (text) => relabel(text, sentences);
}
