import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { TipLayer } from "@/ui/TipLayer";

import "./globals.css";

const description =
  "DNA test results can go out of date. Type the change from your report and see what labs said then, what they say today, and why it changed.";

export const metadata: Metadata = {
  metadataBase: new URL("https://reread-chi.vercel.app"),
  title: { default: "ReRead: has your DNA test result changed?", template: "%s · ReRead" },
  description,
  applicationName: "ReRead",
  authors: [{ name: "Bilal Feroz" }],
  openGraph: { title: "ReRead: has your DNA test result changed?", siteName: "ReRead", description, type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#dcdcda" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        {children}
        <TipLayer />
      </body>
    </html>
  );
}
