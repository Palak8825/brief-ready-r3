import { Wordmark } from "@/components/ui";
import { pageTitle } from "@/components/ui-classes";

/** The landing page's headline, in two sentences, and the line under it. */
export const HEADLINE = ["Paste the client’s message.", "Get a brief you can defend."] as const;
export const DESCRIPTION =
  "BriefReady separates what the client actually said from what’s unclear or missing, quotes the source for every item, and drafts the questions to send back.";

const NAV: [string, string][] = [
  ["#how-it-works", "How it works"],
  ["#privacy", "Privacy"],
  ["#faq", "FAQ"],
];

export function LandingHeader() {
  return (
    <header className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-1 px-5 py-4 text-sm">
      <Wordmark />
      <nav aria-label="On this page" className="flex items-center gap-x-5 max-sm:order-last max-sm:w-full sm:ml-auto sm:gap-x-6">
        {NAV.map(([href, label]) => (
          <a key={href} href={href} className="inline-flex min-h-11 items-center text-body hover:text-ink">
            {label}
          </a>
        ))}
      </nav>
    </header>
  );
}

export function LandingHeadline() {
  return (
    <>
      <h1 id="hero-heading" className={`${pageTitle} text-[44px] leading-[1.04] text-balance sm:text-[62px] lg:text-[76px]`}>
        {HEADLINE[0]} <br className="max-sm:hidden" />
        {HEADLINE[1]}
      </h1>
      <p className="mt-4 max-w-[600px] text-[17px] leading-relaxed text-balance text-muted">{DESCRIPTION}</p>
    </>
  );
}
