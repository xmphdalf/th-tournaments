import Link from "next/link";
import { LogoMark } from "@/components/ui/logo";

/** A view-only link that was turned off or replaced, or never existed. */
export default function SharedLinkNotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col items-start justify-center gap-4 px-5 text-ink">
      <LogoMark className="h-[31px] w-7" />
      <h1 className="m-0 text-[24px] font-bold tracking-[-0.02em]">
        This link doesn&apos;t work any more
      </h1>
      <p className="m-0 text-[15px] leading-normal text-muted">
        The organisers may have turned it off or made a new one. Ask them for the latest link, or
        sign in with your work account.
      </p>
      <Link href="/signin" className="inline-flex h-11 items-center font-semibold">
        Sign in
      </Link>
    </main>
  );
}
