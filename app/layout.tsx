import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SITE } from "@/content/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: SITE.name,
  description: SITE.description,
  alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", siteName: SITE.name, title: SITE.name, description: SITE.description },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#cdebc0" };

// Runs before the first paint, so the plain page never flashes when the fridge is on its way. If the fridge hasn't
// opened after 20 seconds, the plain page comes back.
const BOOT = `(d=>{d.add("fridge");setTimeout(()=>d.contains("ready")||d.remove("fridge"),2e4)})(document.documentElement.classList)`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
