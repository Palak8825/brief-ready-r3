import { BriefSkeleton } from "@/components/Skeletons";
import { Wordmark } from "@/components/Wordmark";
import { pageTitle } from "@/components/ui-classes";
import { DESCRIPTION, POSITIONING } from "@/lib/positioning";

const NAV: [string, string][] = [
  ["#how-it-works", "How it works"],
  ["#privacy", "Privacy"],
  ["#faq", "FAQ"],
];

export function LandingHeader() {
  return (
    <header className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-1 max-sm:gap-x-2 px-5 py-4 text-sm">
      <Wordmark />
      <nav aria-label="On this page" className="flex items-center gap-x-5 max-sm:order-last max-sm:w-full sm:ml-auto sm:gap-x-6">
        {NAV.map(([href, label]) => (
          <a key={href} href={href} className="inline-flex min-h-11 items-center text-body hover:text-ink">
            {label}
          </a>
        ))}
      </nav>
      <div className="flex items-center gap-2 max-sm:ml-auto">
        <a href="/confirm" data-client-link className="inline-flex min-h-11 items-center rounded-full border border-ink px-4 font-medium max-sm:px-3 text-ink hover:bg-white pointer-fine:min-h-[34px]">
          I’m a client
        </a>
        <a href="/judges" data-judges-link className="inline-flex min-h-11 items-center rounded-full border border-ink px-4 font-medium max-sm:px-3 text-ink hover:bg-white pointer-fine:min-h-[34px]">
          For judges
        </a>
      </div>
    </header>
  );
}

export function LandingHeadline() {
  return (
    <>
      <h1 id="hero-heading" className={`${pageTitle} text-[44px] leading-[1.04] text-balance sm:text-[62px] lg:text-[76px]`}>
        {POSITIONING.split(/(?<=,) /)[0]} <br className="max-sm:hidden" />
        {POSITIONING.split(/(?<=,) /)[1]}
      </h1>
      <p className="mt-4 max-w-[600px] text-[17px] leading-relaxed text-balance text-muted">{DESCRIPTION}</p>
    </>
  );
}

/** The page is about to open a brief or a demo, not the landing page. The rules are openingState's (lib/briefs.ts). */
const HIDE_IF_NOT_LANDING = `try{var q=new URLSearchParams(location.search),s=JSON.parse(localStorage.getItem("briefready:briefs:v4")||"null");if(q.has("brief")||q.has("example")||q.has("demo")||!q.has("new")&&s&&s.currentId){document.getElementById("landing-shell").style.display="none";document.getElementById("brief-shell").style.display="flex"}}catch(e){}`;

/**
 * What "/" shows while the app loads: the landing page's own top, in the HTML,
 * so a first visitor on a slow phone reads the headline at once. The script
 * runs before the first paint and hides it from someone returning to a brief.
 */
export function LandingShell() {
  return (
    <>
      <div id="landing-shell" className="flex w-full flex-1 flex-col break-words" suppressHydrationWarning>
        <LandingHeader />
        <div className="mx-auto flex w-full max-w-[1000px] flex-col items-center px-5 pt-10 text-center sm:pt-14">
          <LandingHeadline />
          <div aria-hidden className="mt-8 min-h-[405px] sm:min-h-[290px] w-full max-w-[720px] rounded-xl border border-line bg-white" />
        </div>
      </div>
      {/* A brief or a demo is opening: its own shape, not an empty page. Shown by the script below. */}
      <div id="brief-shell" className="w-full flex-1" style={{ display: "none" }} suppressHydrationWarning>
        <BriefSkeleton />
      </div>
      <script type="text/javascript" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: HIDE_IF_NOT_LANDING }} />
    </>
  );
}
