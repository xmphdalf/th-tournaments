import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { timeZone } from "@/lib/zone";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "TH Tournaments",
  description: "Tech Holding office games: live scores, fixtures and results.",
  icons: { icon: "/logo.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#3D50E1",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={inter.variable}>
      <head>
        {/* The app's time zone for code in the browser (src/lib/zone.ts), before anything renders. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `globalThis.__APP_TIME_ZONE__=${JSON.stringify(timeZone())};`,
          }}
        />
      </head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
