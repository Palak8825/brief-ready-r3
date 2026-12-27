import Link from "next/link";
import { EXAMPLE_BANNER_TEXT } from "@/lib/example-intro";
import { btnQuiet } from "@/components/ui";

/** The example brief's intro: whose words these are and where to find them. Dismissible. */
export function ExampleBanner({ onDismiss }: { onDismiss: () => void }) {
  return (
    <aside
      data-example-banner
      aria-label="About this example"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-line bg-white px-4 py-1 text-sm text-body print:hidden"
    >
      <p className="min-w-0 flex-[1_1_320px]">{EXAMPLE_BANNER_TEXT}</p>
      <Link href="/?new" className="inline-flex min-h-11 items-center gap-1 font-semibold text-ink underline underline-offset-2">
        Try your own <span aria-hidden>→</span>
      </Link>
      <button type="button" className={btnQuiet} onClick={onDismiss} aria-label="Dismiss the example note">
        Dismiss
      </button>
    </aside>
  );
}
