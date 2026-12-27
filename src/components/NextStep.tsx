"use client";

import { MessageCircle } from "@/components/icons";
import { useState, type ReactNode } from "react";
import { CopyButton } from "@/components/CopyButton";
import { EmailLink } from "@/components/EmailLink";
import { btnPrimary, btnSecondary, card, monoLabel } from "@/components/ui";

export interface NextStepProps {
  /** Ticked questions, and how many of the blockers they ask about. */
  questions: number;
  blockersAsked: number;
  /** Updates from a client reply still waiting for you. */
  pendingReplies: number;
  /** The questions went out already. */
  messageCopied: boolean;
  message: () => string;
  /** English or Hinglish, above the buttons that send it. */
  tone?: ReactNode;
  subject: string;
  onMessageCopied?: () => void;
  onOpenReply?: () => void;
  onOpenBrief?: () => void;
}

export type Step = "updates" | "send" | "reply" | "brief";

/** The one thing to do next, from where the brief is. */
export function nextStep(p: Pick<NextStepProps, "questions" | "pendingReplies" | "messageCopied">): Step {
  if (p.pendingReplies > 0) return "updates";
  if (p.questions === 0) return "brief";
  return p.messageCopied ? "reply" : "send";
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "Next step": one sentence and the only primary button on the Review tab. */
export function NextStep(props: NextStepProps) {
  const { questions, blockersAsked, pendingReplies, message, subject, onMessageCopied, onOpenReply, onOpenBrief } = props;
  const step = nextStep(props);
  const [sent, setSent] = useState<"copied" | "failed" | null>(null);

  /** The phone's own share sheet where there is one; anywhere else the message is copied. */
  async function send() {
    const text = message();
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ text });
        onMessageCopied?.();
        return;
      } catch (e) {
        // Closed without choosing an app: nothing was sent.
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setSent("copied");
      onMessageCopied?.();
    } catch {
      setSent("failed");
    }
  }

  const wide = `${btnPrimary} w-full`;
  return (
    <section data-tour="questions" data-next-step={step} aria-labelledby="next-step-heading" className={`${card} flex flex-col gap-3 p-[18px]`}>
      <h2 id="next-step-heading" className={`${monoLabel} text-muted`}>
        Next step
      </h2>
      {step === "updates" && (
        <>
          <p className="text-[15px] text-body">Your client replied. {plural(pendingReplies, "update")} {pendingReplies === 1 ? "is" : "are"} waiting for your yes or no.</p>
          <button type="button" className={wide} onClick={onOpenReply}>
            Review {plural(pendingReplies, "update")} <span aria-hidden>→</span>
          </button>
        </>
      )}
      {step === "brief" && (
        <>
          <p className="text-[15px] text-body">No questions are waiting to be sent. Open the brief and share it with your client to confirm.</p>
          <button type="button" className={wide} onClick={onOpenBrief}>
            Open the final brief <span aria-hidden>→</span>
          </button>
        </>
      )}
      {step === "reply" && (
        <>
          <p className="text-[15px] text-body">Your questions are with the client. When they answer, paste the reply.</p>
          <button type="button" className={wide} onClick={onOpenReply}>
            Paste the client’s reply <span aria-hidden>→</span>
          </button>
        </>
      )}
      {step === "send" && (
        <>
          <p className="text-[15px] text-body">
            {plural(questions, "question")} ready{blockersAsked > 0 && `, including the ${plural(blockersAsked, "blocker")}`}.
          </p>
          <button type="button" data-send-questions className={wide} onClick={() => void send()}>
            Send questions to client <span aria-hidden>→</span>
          </button>
        </>
      )}
      {questions > 0 && props.tone}
      {questions > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <CopyButton label="Copy client message" getText={message} onCopied={onMessageCopied} />
          <a className={btnSecondary} href={`https://wa.me/?text=${encodeURIComponent(message())}`} target="_blank" rel="noopener noreferrer" onClick={onMessageCopied}>
            <MessageCircle aria-hidden className="size-4 shrink-0" />
            WhatsApp
          </a>
          <EmailLink subject={subject} body={message()} onSent={onMessageCopied} />
        </div>
      )}
      <p aria-live="polite" className="text-sm text-body empty:hidden">
        {sent === "copied" ? "Copied. Paste it into your chat with the client." : sent === "failed" ? "Couldn’t copy by itself. Use one of the buttons above." : ""}
      </p>
    </section>
  );
}
