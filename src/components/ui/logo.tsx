import { cn } from "@/lib/cn";

/** The TH hexagon "H" (same path as public/logo.svg), in brand blue unless `className` sets a colour. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="250 50 888 980"
      aria-hidden="true"
      className={cn("flex-none text-brand", className)}
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M1077.99 251.802L752.443 65.5684C716.158 44.8105 671.686 44.8105 635.401 65.5684L309.858 251.802C272.855 272.97 250 312.494 250 355.312V724.687C250 767.508 272.855 807.03 309.858 828.198L635.401 1014.43C671.686 1035.19 716.158 1035.19 752.443 1014.43L1077.99 828.198C1114.99 807.03 1137.84 767.508 1137.84 724.687V355.312C1137.84 312.494 1114.99 272.97 1077.99 251.802ZM893.687 788.168V570.093L796.024 587.389V788.168H893.687ZM591.82 466.643V291.136L494.158 343.354V788.168H591.82V593.055L893.694 539.528V466.653L591.82 466.643ZM893.687 435.396V304.195L796.024 356.535V435.396H893.687Z"
      />
    </svg>
  );
}
