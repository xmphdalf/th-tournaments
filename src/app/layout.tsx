import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { BrandProvider } from "@/components/brand";
import { allowedDomain, appName, appTagline, brandColors, locale, logoUrl } from "@/lib/config";
import { timeZone } from "@/lib/zone";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
});

// Name, logo, colour and time zone come from the environment when the server runs, not when the
// image is built, so one build serves any installation.
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return {
    title: appName(),
    description: `${appName()}: ${appTagline()}`,
    icons: { icon: logoUrl() ?? "/brand/mark.svg" },
  };
}

export function generateViewport(): Viewport {
  return { width: "device-width", initialScale: 1, themeColor: brandColors().brand };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const colors = brandColors();
  const style = {
    "--color-brand": colors.brand,
    "--color-brand-dark": colors.dark,
    "--color-brand-tint": colors.tint,
  } as React.CSSProperties;
  return (
    <html lang={locale()} className={inter.variable} style={style}>
      <body className="min-h-dvh">
        <BrandProvider
          brand={{
            name: appName(),
            logoUrl: logoUrl(),
            domain: allowedDomain(),
            timeZone: timeZone(),
          }}
        >
          {children}
        </BrandProvider>
      </body>
    </html>
  );
}
