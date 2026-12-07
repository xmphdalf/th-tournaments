import { cn } from "@/lib/cn";

/**
 * Cards from the mocks, as class helper + component (so a <Link> can be a card too).
 *  outline: white, 1px grey border, 18px corners (sport cards, bracket cards)
 *  surface: light grey panel, 16px corners (score panel, info panels)
 *  brand:   blue block, 20px corners (the "Resume" card)
 * Padding is left to the page: the mocks use 20px on most and 28/20 on the score panel.
 */
export type CardVariant = "outline" | "surface" | "brand";

const CARD: Record<CardVariant, string> = {
  outline: "rounded-[18px] border border-border bg-white text-ink",
  surface: "rounded-card bg-surface text-ink",
  brand: "rounded-[20px] bg-brand text-white",
};

export function cardClass(variant: CardVariant = "outline", className?: string) {
  return cn(CARD[variant], className);
}

export function Card({
  variant,
  className,
  ...props
}: { variant?: CardVariant } & React.ComponentProps<"div">) {
  return <div className={cardClass(variant, className)} {...props} />;
}
