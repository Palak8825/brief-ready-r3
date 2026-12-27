import type { Metadata } from "next";
import ConfirmPage from "@/components/ConfirmPage";

export const metadata: Metadata = {
  title: "Confirm your brief · BriefReady",
  description: "Check each item of your project brief beside your own words and send one reply back. No account needed.",
  // The preview your client sees under the link, in WhatsApp or email. Never a word of the brief: it is after the #.
  openGraph: { type: "website", siteName: "BriefReady", title: "Please confirm your brief", description: "Check each item of your project brief beside your own words and send one reply back. No account needed.", images: "/opengraph-image.png" },
  // A link carries one client's brief: never indexed.
  robots: { index: false, follow: false },
};

export default function Confirm() {
  return (
    <main className="flex w-full flex-1 flex-col">
      <ConfirmPage />
    </main>
  );
}
