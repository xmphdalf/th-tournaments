import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/**
 * Buttons from the mocks. Every one is at least 44px tall.
 *  variant: primary (blue, white text) · secondary (white, grey border) · quiet (blue text, no box)
 *           · on-brand (white on a blue card, e.g. "Resume")
 *  size:    md 44px · lg 52px (sheet footers) · xl 56px (phone's main action)
 * Pass `href` to get a link that looks the same.
 */
type Variant = "primary" | "secondary" | "quiet" | "on-brand";
type Size = "md" | "lg" | "xl";

const VARIANT: Record<Variant, string> = {
  primary: "bg-brand font-bold text-white hover:bg-brand-dark disabled:opacity-50",
  secondary: "border border-border-strong bg-white font-semibold text-ink disabled:opacity-50",
  quiet: "px-1 font-semibold text-brand",
  "on-brand": "bg-white font-bold text-brand-dark",
};

const SIZE: Record<Size, string> = {
  md: "h-11 rounded-[10px] px-4 text-sm",
  lg: "h-[52px] rounded-xl px-5 text-[15px]",
  xl: "h-14 rounded-[14px] px-5 text-base",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(
    "inline-flex items-center justify-center",
    SIZE[size],
    VARIANT[variant],
    variant === "quiet" && "px-1",
    className,
  );
}

type Common = { variant?: Variant; size?: Size };

export function Button({
  variant,
  size,
  className,
  type = "button",
  ...props
}: Common & ComponentProps<"button">) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({
  variant,
  size,
  className,
  ...props
}: Common & ComponentProps<typeof Link>) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
