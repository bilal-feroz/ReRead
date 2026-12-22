import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { TipLayer } from "@/ui/TipLayer";

import "./globals.css";

const description =
  "Look up a genetic variant, or paste DNA, and see how its reading has changed since your report was written, and why.";

export const metadata: Metadata = {
  title: { default: "ReRead: has the reading of your DNA changed?", template: "%s · ReRead" },
  description,
  applicationName: "ReRead",
  authors: [{ name: "Bilal Feroz" }],
  openGraph: { title: "ReRead", description, type: "website" },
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
