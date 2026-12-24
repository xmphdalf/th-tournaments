"use client";

import { createContext, useContext } from "react";
import { setBrowserTimeZone } from "@/lib/zone";

/** What this installation is called, its logo and email domain (src/lib/config.ts), for any component. */
export type Brand = {
  name: string;
  logoUrl: string | null;
  /** The email domain people sign in with ("example.com"), or "" when any address may. */
  domain: string;
  /** The app's time zone (src/lib/zone.ts); optional so tests can leave it out. */
  timeZone?: string;
};

const BrandContext = createContext<Brand>({ name: "Tournaments", logoUrl: null, domain: "" });

export function BrandProvider({ brand, children }: { brand: Brand; children: React.ReactNode }) {
  // Code in the browser reads the zone from here (src/lib/zone.ts). Set while rendering, so it's
  // in place before any child renders a date.
  setBrowserTimeZone(brand.timeZone);
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

export function useBrand(): Brand {
  return useContext(BrandContext);
}

/**
 * The product name as the header and sign-in card set it: every word but the last in extra bold,
 * the last word in the regular weight ("**Spring Club** Tournaments").
 */
export function BrandName() {
  const { bold, rest } = brandParts(useBrand().name);
  if (!bold) return <span className="font-normal">{rest}</span>;
  return (
    <>
      <b className="font-extrabold">{bold}</b> <span className="font-normal">{rest}</span>
    </>
  );
}

/** "Spring Club Tournaments" → bold "Spring Club", regular "Tournaments". */
export function brandParts(name: string): { bold: string; rest: string } {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const rest = words.pop() ?? "";
  return { bold: words.join(" "), rest };
}
