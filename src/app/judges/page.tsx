import type { Metadata } from "next";
import JudgesPage from "@/components/JudgesPage";
import { judgeProof } from "@/lib/judge-proof";

export const metadata: Metadata = {
  title: "Judges · BriefReady",
  description: "Round 3 demos for the judging panel.",
  robots: { index: false, follow: false },
};

export default function Judges() {
  return <JudgesPage proof={judgeProof()} />;
}
