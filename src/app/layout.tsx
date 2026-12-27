import type { Metadata } from "next";
import { Instrument_Serif, Inter } from "next/font/google";
import { DESCRIPTION } from "@/lib/positioning";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

/** Page titles and landing headings only (the font-serif class). */
const instrumentSerif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400" });

const TITLE = "BriefReady · The brief your client agreed to";

export const metadata: Metadata = {
  // On Vercel, the project's own address: the link preview's picture needs a full one.
  metadataBase: new URL(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"),
  title: TITLE,
  description: DESCRIPTION,
  // The picture is opengraph-image.png, beside this file.
  openGraph: { type: "website", siteName: "BriefReady", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${instrumentSerif.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
