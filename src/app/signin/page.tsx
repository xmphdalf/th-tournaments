import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandName } from "@/components/brand";
import { LogoMark } from "@/components/ui/logo";
import { allowedDomain, appTagline } from "@/lib/config";
import { googleEnabled } from "@/lib/auth";
import { currentViewer } from "@/lib/guards";
import { safeNext } from "@/lib/signup/rules";
import { signIn } from "./actions";
import { PasswordForm } from "./password-form";

// Mocks: design/mock/Signin.dc.html (desktop card), M-Signin.dc.html (phone, button at the bottom).
export default async function SigninPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  // From a sign-up link: come back to it after signing in.
  const next = safeNext((await searchParams).next);
  if (await currentViewer()) redirect(next);
  // Without Google keys (the pilot), pilot accounts sign in with email and password.
  const google = googleEnabled();
  const domain = allowedDomain();
  return (
    <div className="flex min-h-dvh flex-col bg-brand-tint leading-[normal] px-6 pb-10 text-ink md:items-center md:justify-center md:px-6 md:py-12">
      <main className="flex flex-1 flex-col items-center justify-center gap-6 text-center md:w-full md:max-w-[420px] md:flex-none md:gap-7 md:rounded-[24px] md:bg-white md:px-10 md:py-12 md:shadow-[0_1px_3px_rgba(31,34,51,0.06)]">
        <LogoMark className="h-[71px] w-16 md:h-[62px] md:w-14" />
        <div>
          <h1 className="m-0 text-[28px] text-text md:tracking-[-0.01em]">
            <BrandName />
          </h1>
          <p className="mt-2.5 mb-0 text-[15px] leading-normal text-muted">{appTagline()}</p>
        </div>
        {google ? (
          <SignInButton className="hidden md:flex" next={next} />
        ) : (
          <PasswordForm next={next === "/" ? undefined : next} />
        )}
        {!google && (
          <p className="m-0 text-[14px] text-muted">
            New here?{" "}
            <Link
              href={next === "/" ? "/signup" : `/signup?next=${encodeURIComponent(next)}`}
              className="font-semibold no-underline"
            >
              Create an account
            </Link>
          </p>
        )}
        {domain && (
          <p className="m-0 hidden text-[13px] text-muted md:block">{domain} accounts only</p>
        )}
      </main>
      {google ? <SignInButton className="md:hidden" next={next} /> : null}
      {domain && (
        <p className="mt-3.5 mb-0 text-center text-[13px] text-muted-2 md:hidden">
          {domain} accounts only
        </p>
      )}
    </div>
  );
}

function SignInButton({ className, next }: { className: string; next: string }) {
  return (
    <form action={signIn} className={className + " w-full"}>
      <input type="hidden" name="next" value={next} />
      <button
        type="submit"
        className="flex h-14 w-full items-center justify-center rounded-[14px] bg-brand text-[16px] font-semibold text-white hover:bg-brand-dark md:h-[52px] md:gap-2.5 md:rounded-xl md:text-[15px]"
      >
        Sign in with your work account
      </button>
    </form>
  );
}
