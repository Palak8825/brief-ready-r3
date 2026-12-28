import { InfoTip } from "@/components/ui";
import { CONTACTS_NOT_IN_MEDIA, hiddenContacts } from "@/lib/contact-mask";

/** "Hidden before analysis: 2 phone numbers and 1 email ⓘ", only when the text has any. */
export function HiddenContacts({ text, className = "" }: { text: string; className?: string }) {
  const found = hiddenContacts(text);
  if (!found) return null;
  return (
    <div data-hidden-contacts className={`flex flex-wrap items-center gap-x-1 ${className}`}>
      <span>Hidden before analysis: {found}</span>
      <InfoTip label="What is hidden" align="left">
        {CONTACTS_NOT_IN_MEDIA}
      </InfoTip>
    </div>
  );
}
