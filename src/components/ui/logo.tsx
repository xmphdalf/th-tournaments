"use client";

import { useBrand } from "@/components/brand";
import { cn } from "@/lib/cn";

/**
 * The installation's logo (APP_LOGO_URL), or the built-in mark (same drawing as public/logo.svg):
 * a trophy cut out of a rounded square, in brand blue unless `className` sets a colour.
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
    <svg viewBox="0 0 888 980" aria-hidden="true" className={cn("flex-none text-brand", className)}>
      <path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d={MARK} />
    </svg>
  );
}

/** Rounded square with a trophy cut out. Same box ratio as the earlier mark, so sizes don't move. */
export const MARK =
  "M190 45H698A190 190 0 0 1 888 235V745A190 190 0 0 1 698 935H190A190 190 0 0 1 0 745V235A190 190 0 0 1 190 45Z" +
  "M254 300H634V420C634 510 575 578 479 596V710H574V780H314V710H409V596C313 578 254 510 254 420Z";
