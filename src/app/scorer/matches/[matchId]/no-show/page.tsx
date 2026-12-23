import { notFound, redirect } from "next/navigation";
import { NoShowForm } from "@/components/scorer/no-show-form";
import { PadHeader } from "@/components/scorer/pad-parts";
import { AppHeader } from "@/components/shell/app-header";
import { formatTime } from "@/lib/format";
import { requireSession } from "@/lib/guards";
import { canScoreMatch } from "@/lib/permissions";
import { getScorerMatch } from "@/lib/queries/scorer";

// Mock: design/mock/Scorer-NoShow.dc.html (web: the same layout, centred).
export default async function NoShowPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  const viewer = await requireSession();
  const m = await getScorerMatch(matchId, viewer);
  if (!m) notFound();
  if (!canScoreMatch(viewer, m)) redirect("/scorer");
  if (m.status !== "UPCOMING" && m.status !== "WAITING") redirect(`/scorer/matches/${m.id}`);
  // Reporting opens 10 minutes after the start time (requirements §9.1; the server checks too).
  const opensAt = m.scheduledAt ? new Date(m.scheduledAt.getTime() + 10 * 60_000) : null;
  const tooEarly = !!opensAt && opensAt > new Date();

  return (
    <div className="flex min-h-dvh flex-col leading-[normal] text-ink md:block">
      <PadHeader
        title="Didn't turn up"
        back={`/scorer/matches/${m.id}`}
        backLabel="Back to the match"
      />
      <div className="hidden md:block">
        <AppHeader mode="scorer" />
      </div>
      <main className="flex flex-1 flex-col gap-[22px] p-5 md:mx-auto md:max-w-[480px] md:px-8 md:pt-10 md:pb-20">
        <div>
          <div className="text-[13px] text-muted">
            {m.game}
            {m.label ? ` · ${m.label}` : ""}
            {m.scheduledAt ? ` · due ${formatTime(m.scheduledAt)}` : ""}
          </div>
          <h1 className="mt-2 mb-0 text-[28px] font-bold tracking-[-0.02em]">
            {m.nameA} vs {m.nameB}
          </h1>
        </div>
        <NoShowForm
          matchId={m.id}
          nameA={m.nameA}
          nameB={m.nameB}
          tooEarly={tooEarly}
          note={
            <div className="rounded-[14px] bg-surface px-4 py-3.5 text-[14px] leading-[1.55] text-ink-2">
              {tooEarly && opensAt && (
                <>
                  Wait 10 minutes after the start time first: you can report from{" "}
                  {formatTime(opensAt)}.
                  <br />
                </>
              )}
              The admin decides what happens next: a new time, a walkover, or a replacement player.
            </div>
          }
        />
      </main>
    </div>
  );
}
