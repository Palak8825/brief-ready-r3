import type { Metadata } from "next";
import { TrustReport } from "@/components/TrustReport";

export const metadata: Metadata = {
  title: "Trust report · BriefReady",
  description: "How BriefReady does on made-up client messages with known answers, run on the real AI. The misses are listed too.",
};

export default function Trust() {
  return <TrustReport />;
}
