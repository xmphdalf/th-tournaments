import Image from "next/image";

/**
 * Temporary stand-in for a screen that hasn't been built yet.
 * Replace it with the real screen using `/build-screen <route>`.
 */
export function ScreenPlaceholder({ title, mocks }: { title: string; mocks: string }) {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-3 px-6 py-16">
      <Image src="/logo.svg" alt="TH Tournaments" width={28} height={31} />
      <h1 className="text-[28px] font-bold tracking-tight text-ink">{title}</h1>
      <p className="text-muted">Not built yet. Match these mocks in design/mock/:</p>
      <p className="rounded-[12px] bg-surface px-4 py-3 text-sm text-muted-2">{mocks}</p>
    </main>
  );
}
