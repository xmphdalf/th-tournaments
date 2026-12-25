import { notFound, redirect } from "next/navigation";
import { CarromPad } from "@/components/scorer/carrom-pad";
import { MyMatchesLink, PadHeader } from "@/components/scorer/pad-parts";
import { RallyPad } from "@/components/scorer/rally-pad";
import { StartForm } from "@/components/scorer/start-form";
import { TakeOverForm } from "@/components/scorer/take-over-form";
import { AppHeader } from "@/components/shell/app-header";
import { formatWhen } from "@/lib/format";
import { requireSession } from "@/lib/guards";
import { canScoreMatch, holdsMatch } from "@/lib/permissions";
import { getScorerMatch } from "@/lib/queries/scorer";
import { cricketLine, matchRulesOf, type MatchRules, type RuleSport } from "@/lib/scoring/rules";
import { CricketPad } from "@/components/scorer/cricket-pad";

/** The Start screen's rules line, from this match's own rules (requirements §7). */
function rulesLine(sport: RuleSport, r: MatchRules): string {
  if (sport === "CRICKET") return cricketLine(r, true);
  if (sport === "FOOSBALL") return `rounds to ${r.target} · decider win by 2, max ${r.deciderCap}`;
  if (sport === "CARROM")
    return r.pickWinner ? "Pick the winner" : `rounds to ${r.target} · fouls cost 1 point`;
  return `rounds to ${r.target}, win by 2`;
}

// Mocks: Scorer-Start / W-Scorer-Start before the match starts; then the sport's pad
// (Scorer-TT, Scorer-Foosball, Scorer-Pickleball, Scorer-Carrom and their W- versions).
export default async function ScorerMatchPage({
  params,
}: {
  params: Promise<{ matchId: string }>;
}) {
  const { matchId } = await params;
  const viewer = await requireSession();
  const m = await getScorerMatch(matchId, viewer);
  if (!m) notFound();
  if (!canScoreMatch(viewer, m)) redirect("/scorer");

  const label = m.label ? ` · ${m.label}` : "";
  const venue = m.venue ? ` · ${m.venue}` : "";

  if (m.status === "UPCOMING" || m.status === "WAITING") {
    return (
      <div className="flex min-h-dvh flex-col leading-[normal] text-ink md:block">
        <PadHeader title="Start match" />
        <div className="hidden md:block">
          <AppHeader mode="scorer" />
        </div>
        <main className="flex flex-1 flex-col gap-5 px-5 pt-5 pb-4 md:mx-auto md:max-w-[640px] md:gap-7 md:px-8 md:pt-10 md:pb-20">
          <div className="hidden md:block">
            <MyMatchesLink />
          </div>
          <div>
            <div className="text-[13px] text-muted md:text-[14px]">
              {m.game}
              {venue}
              {m.scheduledAt ? ` · ${formatWhen(m.scheduledAt)}` : ""}
            </div>
            <h1 className="mt-2 mb-0 text-[30px] font-bold tracking-[-0.02em] md:text-[36px]">
              {m.nameA} vs {m.nameB}
            </h1>
            <div className="mt-1.5 text-[14px] text-muted md:text-[15px]">
              {m.sport === "CRICKET"
                ? rulesLine(m.sport, m.info.rules ?? matchRulesOf(m.sport, null))
                : `${m.info.bestOf === 1 ? "1 round" : `Best of ${m.info.bestOf}`} · ${rulesLine(m.sport, m.info.rules ?? matchRulesOf(m.sport, null))}`}
            </div>
            {/* Any scorer may start any match (21 Dec); starting it makes it theirs. */}
            {m.scorerName && m.scorerId !== viewer.personId && (
              <div className="mt-1.5 text-[14px] text-muted md:text-[15px]">
                {m.scorerName} is down to score it. Starting makes it yours.
              </div>
            )}
          </div>
          <StartForm
            matchId={m.id}
            sport={m.sport}
            defaultMode={m.defaultMode}
            nameA={m.nameA}
            nameB={m.nameB}
            bestOf={m.info.bestOf}
            pickWinner={m.sport === "CARROM" && Boolean(m.info.rules?.pickWinner)}
          />
        </main>
      </div>
    );
  }

  // Live and held by another scorer: take it over first, so two phones never score it (21 Dec).
  if (m.status === "LIVE" && !holdsMatch(viewer, m)) {
    const scorer = m.scorerName ?? "Someone";
    return (
      <div className="flex min-h-dvh flex-col leading-[normal] text-ink md:block">
        <PadHeader title="Take over" />
        <div className="hidden md:block">
          <AppHeader mode="scorer" />
        </div>
        <main className="flex flex-1 flex-col gap-5 px-5 pt-5 pb-4 md:mx-auto md:max-w-[640px] md:gap-7 md:px-8 md:pt-10 md:pb-20">
          <div className="hidden md:block">
            <MyMatchesLink />
          </div>
          <div>
            <div className="flex items-center gap-2 text-[13px] font-semibold text-live-dark md:text-[14px]">
              <span aria-hidden="true" className="size-2 rounded-full bg-live" />
              Live · {m.game}
              {label}
              {venue}
            </div>
            <h1 className="mt-2 mb-0 text-[30px] font-bold tracking-[-0.02em] md:text-[36px]">
              {m.nameA} vs {m.nameB}
            </h1>
            <div className="mt-1.5 text-[14px] tabular-nums text-muted md:text-[15px]">
              {m.cricket ?? (
                <>
                  Rounds {m.games[0]}–{m.games[1]}
                  {m.current && ` · ${m.current.a}–${m.current.b}`}
                </>
              )}{" "}
              · {scorer} is scoring
            </div>
          </div>
          <TakeOverForm matchId={m.id} scorer={scorer} />
        </main>
      </div>
    );
  }

  const web = (
    <div className="hidden md:block">
      <AppHeader mode="scorer" />
    </div>
  );
  const common = { matchId: m.id, info: m.info, events: m.events, nameA: m.nameA, nameB: m.nameB };
  return (
    <>
      {web}
      {m.sport === "CRICKET" ? (
        <CricketPad
          {...common}
          title={`${m.game}${label}${venue}`}
          squadA={m.squadA}
          squadB={m.squadB}
        />
      ) : m.sport === "CARROM" && !m.info.rules?.pickWinner ? (
        <CarromPad {...common} title={`${m.game}${venue}`} />
      ) : (
        <RallyPad
          {...common}
          title={
            m.sport === "PICKLEBALL" || m.sport === "CARROM"
              ? `${m.game}${venue}`
              : `${m.game}${label}`
          }
          membersA={m.membersA}
          membersB={m.membersB}
        />
      )}
    </>
  );
}
