"use client";

import { Mail } from "@/components/icons";
import { useState } from "react";
import { btnQuiet } from "@/components/ui";
import { mailLink } from "@/lib/mail";

/** "Send by email": the freelancer's own mail app, with the message filled in. A message too long for that is copied first. */
export function EmailLink({ subject, body, onSent }: { subject: string; body: string; onSent?: () => void }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const mail = mailLink(subject, body);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <a
        data-send-email
        className={`${btnQuiet} gap-1.5`}
        href={mail.href}
        title="Opens your own mail app. BriefReady sends nothing."
        onClick={() => {
          if (!mail.fits) void navigator.clipboard.writeText(body).then(() => setCopied("yes"), () => setCopied("no"));
          onSent?.();
        }}
      >
        <Mail aria-hidden className="size-4 shrink-0" />
        Send by email
      </a>
      <span aria-live="polite" className="text-sm text-body empty:hidden">
        {copied === "yes" ? "Copied: paste it into the email." : copied === "no" ? "This one is too long for a mail link. Copy it, then paste it into the email." : ""}
      </span>
    </span>
  );
}
