"use client";

import { useBrand } from "@/components/brand";
import { MARK_PATH, MARK_VIEWBOX } from "@/lib/brand-mark";
import { cn } from "@/lib/cn";

/**
 * The installation's logo (APP_LOGO_URL), or the built-in "Versus" mark (src/lib/brand-mark.ts),
 * in brand blue unless `className` sets a colour.
 */
export function LogoMark({ className }: { className?: string }) {
  const { logoUrl, name } = useBrand();
  if (logoUrl) {
    // Any URL an installation gives, at any size, so a plain image rather than next/image.
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt=""
        aria-hidden="true"
        className={cn("flex-none object-contain", className)}
        title={name}
      />
    );
  }
  return (
    <svg
      viewBox={MARK_VIEWBOX}
      aria-hidden="true"
      className={cn("flex-none text-brand", className)}
    >
      <path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d={MARK_PATH} />
    </svg>
  );
}
