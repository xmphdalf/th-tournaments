import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoMark } from "@/components/ui/logo";
import { currentViewer } from "@/lib/guards";
import { safeNext } from "@/lib/signup/rules";
import { SignUpForm } from "./signup-form";
import { allowedDomain } from "@/lib/config";

// Same card as the sign-in page (Signin / M-Signin mocks). Anyone with an allowed email can make
// an account: registered for the tournament → Player, otherwise Viewer (requirements §3).
export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeNext((await searchParams).next);
  if (await currentViewer()) redirect(next);
  const domain = allowedDomain();
  return (
    <div className="flex min-h-dvh flex-col bg-brand-tint leading-[normal] px-6 pt-10 pb-10 text-ink md:items-center md:justify-center md:px-6 md:py-12">
      <main className="flex flex-1 flex-col items-center justify-center gap-6 text-center md:w-full md:max-w-[420px] md:flex-none md:gap-7 md:rounded-[24px] md:bg-white md:px-10 md:py-12 md:shadow-[0_1px_3px_rgba(31,34,51,0.06)]">
        <LogoMark className="h-[62px] w-14" />
        <div>
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.01em]">Create your account</h1>
          <p className="mt-2.5 mb-0 text-[15px] leading-normal text-muted">
            Use your work email. If you signed up for the tournament, you&apos;ll see your matches.
          </p>
        </div>
        <SignUpForm next={next === "/" ? undefined : next} />
        <p className="m-0 text-[14px] text-muted">
          Already have an account?{" "}
          <Link
            href={next === "/" ? "/signin" : `/signin?next=${encodeURIComponent(next)}`}
            className="font-semibold no-underline"
          >
            Sign in
          </Link>
        </p>
      </main>
      {domain && (
        <p className="mt-3.5 mb-0 text-center text-[13px] text-muted-2 md:mt-5">
          {domain} accounts only
        </p>
      )}
    </div>
  );
}
