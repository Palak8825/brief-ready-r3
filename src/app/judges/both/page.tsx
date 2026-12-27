import type { Metadata } from "next";
import { BothSides } from "@/components/BothSides";

export const metadata: Metadata = {
  title: "Both sides at once · BriefReady",
  description: "The client’s page and the freelancer’s brief, side by side.",
  robots: { index: false, follow: false },
};

export default function BothSidesPage() {
  return <BothSides />;
}
