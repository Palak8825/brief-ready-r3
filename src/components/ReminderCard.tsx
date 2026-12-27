"use client";

import { useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { EmailLink } from "@/components/EmailLink";
import { btnSecondary, Pill } from "@/components/ui";
import { REMINDER_LANGUAGES, reminderMessage, type Reminder, type ReminderLanguage } from "@/lib/reminder";

/** "No reply yet · Copy a reminder": after two days. Written for you; you send it, or don't. */
export function ReminderCard({ reminder, subject }: { reminder: Reminder; subject: string }) {
  const [language, setLanguage] = useState<ReminderLanguage>("English");
  const text = reminderMessage(reminder, language, window.location.origin);
  return (
    <section data-reminder aria-label="Reminder for your client" className="flex flex-col gap-3 rounded-xl border border-unclear-line bg-white px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Pill tone="unclear">{reminder.line}</Pill>
        <span className="text-[15px] text-body">It has been two days. Here is a reminder with the same link; nothing is sent by itself.</span>
      </div>
      <div role="group" aria-label="Language of the reminder" className="flex gap-1.5">
        {REMINDER_LANGUAGES.map((l) => (
          <button key={l} type="button" aria-pressed={language === l} className={`min-h-11 rounded-full border px-3.5 text-sm font-medium pointer-fine:min-h-8 ${language === l ? "border-ink bg-selected text-ink" : "border-line-strong text-muted hover:bg-field"}`} onClick={() => setLanguage(l)}>
            {l}
          </button>
        ))}
      </div>
      {/* The link is long: the message shows its words, and carries the link when copied or sent. */}
      <p data-reminder-text className="rounded-[10px] bg-field px-3 py-2 text-[15px] text-ink">
        {text.split("\n")[0]} <span className="text-muted">+ your link</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton label="Copy a reminder" getText={() => text} />
        <a className={btnSecondary} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
          WhatsApp
        </a>
        <EmailLink subject={subject} body={text} />
      </div>
    </section>
  );
}
