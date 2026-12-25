import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/shell/app-header";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/cn";
import { cricketScoreName } from "@/lib/config";
import { requireSession } from "@/lib/guards";
import {
  getCricketPlayerPage,
  statLines,
  type PlayerTournament,
} from "@/lib/queries/cricket-player";

// A player's cricket stats (25 Dec): MVP points and player of the match, batting, bowling and
// fielding for a tournament, match by match, and every tournament side by side. Their imported
// history (rating and career totals) shows only on their own page, as on their score card.

function Tiles({ title, rows }: { title: string; rows: { l: string; v: string }[] }) {
  const id = `t-${title.toLowerCase()}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5">
      <h2 id={id} className="m-0 text-[17px] font-bold md:text-[18px]">
        {title}
      </h2>
      <dl className="m-0 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 md:gap-2.5">
        {rows.map((r) => (
          <div
            key={r.l}
            className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-surface px-3 py-2.5"
          >
            <dt className="truncate text-[12.5px] text-muted">{r.l}</dt>
            <dd className="m-0 text-[18px] font-bold tabular-nums md:text-[19px]">{r.v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Matches({ t }: { t: PlayerTournament }) {
  return (
    <section aria-labelledby="by-match" className="flex flex-col gap-2">
      <h2 id="by-match" className="m-0 text-[17px] font-bold md:text-[18px]">
        Match by match
      </h2>
      {t.matches.length ? (
        <ul className="m-0 list-none p-0">
          {t.matches.map((m) => (
            <li key={m.id} className="border-t border-divider">
              <Link
                href={`/matches/${m.id}`}
                className="flex items-center gap-3 py-3 text-ink no-underline"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">
                    {m.against}
                    {m.pom && (
                      <span className="ml-2 rounded-full bg-brand-tint px-2 py-0.5 text-[11.5px] font-bold text-brand-dark">
                        Player of the match
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-muted tabular-nums">
                    {[m.when, m.result, m.points ? `${m.points} pts` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="flex flex-none flex-col items-end text-[14px] tabular-nums">
                  {m.bat && <span className="font-semibold">{m.bat}</span>}
                  {m.bowl && <span className="text-muted-2">{m.bowl}</span>}
                  {m.field && <span className="text-[12.5px] text-muted">{m.field}</span>}
                  {!m.bat && !m.bowl && !m.field && (
                    <span className="text-[13px] text-muted">{m.simple ? "Simple" : "–"}</span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 border-t border-divider pt-2.5 text-[14px] text-muted">
          No matches played yet.
        </p>
      )}
      {t.matches.some((m) => m.simple) && (
        <p className="m-0 text-[13px] text-muted">
          Matches scored in Simple keep the team&apos;s runs and wickets only, so they add nothing
          to anyone&apos;s own numbers.
        </p>
      )}
    </section>
  );
}

export default async function CricketPlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ personId: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const viewer = await requireSession();
  const { personId } = await params;
  const { t: pick } = await searchParams;
  const page = await getCricketPlayerPage(personId, viewer);
  if (!page) notFound();
  const t = page.tournaments.find((x) => x.gameId === pick) ?? page.tournaments[0] ?? null;
  const lines = t ? statLines(t.stats) : null;
  const name = cricketScoreName();

  return (
    <>
      <AppHeader
        back={{ label: "Cricket", href: t ? `/games/${t.gameId}?view=stats` : "/cricket" }}
      />
      <main className="mx-auto flex max-w-[1104px] flex-col gap-7 px-5 pt-5 pb-8 leading-[normal] text-ink md:gap-9 md:px-8 md:pt-10 md:pb-20">
        <div className="flex flex-col gap-1.5">
          <Link
            href={t ? `/games/${t.gameId}?view=stats` : "/cricket"}
            className="hidden self-start text-[14px] font-medium text-muted no-underline hover:text-muted md:block"
          >
            &lt; Cricket stats
          </Link>
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:text-[32px]">
            {page.name}
          </h1>
          <p className="m-0 text-[14px] text-muted md:text-[15px]">
            {t ? `${t.team} · ${t.name}` : "Cricket"}
          </p>
          {page.own && (
            <Link
              href="/cricket"
              className="inline-flex min-h-11 items-center self-start text-[14px] font-semibold text-brand no-underline md:min-h-0"
            >
              Your cricket card &gt;
            </Link>
          )}
        </div>

        {page.tournaments.length > 1 && (
          <nav aria-label="Tournament" className="-mt-2 flex flex-wrap gap-2">
            {page.tournaments.map((x) => (
              <Link
                key={x.gameId}
                href={`/cricket/players/${page.id}?t=${x.gameId}`}
                aria-current={x.gameId === t?.gameId ? "page" : undefined}
                className={cn(
                  "inline-flex h-10 items-center rounded-full border px-4 text-[14px] font-semibold no-underline",
                  x.gameId === t?.gameId
                    ? "border-brand bg-select-bg text-brand-dark"
                    : "border-border text-ink",
                )}
              >
                {x.name}
              </Link>
            ))}
          </nav>
        )}

        {!t || !lines ? (
          <EmptyState>No cricket matches yet.</EmptyState>
        ) : (
          <>
            <section aria-labelledby="mvp" className="flex flex-col gap-2.5">
              <h2 id="mvp" className="m-0 text-[17px] font-bold md:text-[18px]">
                Most valuable player points
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5 md:gap-2.5">
                <div className="col-span-2 flex flex-col gap-0.5 rounded-xl bg-brand-tint px-3.5 py-3 sm:col-span-1">
                  <span className="text-[12.5px] font-semibold text-brand-dark">
                    {t.rank ? `MVP #${t.rank}` : "MVP"}
                  </span>
                  <span className="text-[24px] font-extrabold tabular-nums">{t.mvp.total} pts</span>
                </div>
                {[
                  ["By the bat", t.mvp.bat],
                  ["By the ball", t.mvp.ball],
                  ["In the field", t.mvp.field],
                  ["Player of the match", t.pom],
                ].map(([l, v]) => (
                  <div key={l} className="flex flex-col gap-0.5 rounded-xl bg-surface px-3.5 py-3">
                    <span className="text-[12.5px] text-muted">{l}</span>
                    <span className="text-[20px] font-bold tabular-nums">
                      {l === "Player of the match" ? `${v}×` : `${v} pts`}
                    </span>
                  </div>
                ))}
              </div>
            </section>
            <Tiles title="Batting" rows={lines.batting} />
            <Tiles title="Bowling" rows={lines.bowling} />
            <Tiles title="Fielding" rows={lines.fielding} />
            <Matches t={t} />
          </>
        )}

        {page.tournaments.length > 0 && (
          <section aria-labelledby="by-tournament" className="flex flex-col gap-2.5">
            <h2 id="by-tournament" className="m-0 text-[17px] font-bold md:text-[18px]">
              Tournament by tournament
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-right text-[14.5px] tabular-nums">
                <thead>
                  <tr className="text-[12.5px] text-muted">
                    <th scope="col" className="pb-2.5 text-left font-semibold">
                      Tournament
                    </th>
                    <th scope="col" className="pb-2.5 font-semibold">
                      <abbr title="Matches" className="no-underline">
                        M
                      </abbr>
                    </th>
                    <th scope="col" className="pb-2.5 font-semibold">
                      Runs
                    </th>
                    <th scope="col" className="pb-2.5 font-semibold">
                      <abbr title="Highest score" className="no-underline">
                        HS
                      </abbr>
                    </th>
                    <th scope="col" className="pb-2.5 font-semibold">
                      <abbr title="Strike rate" className="no-underline">
                        SR
                      </abbr>
                    </th>
                    <th scope="col" className="pb-2.5 font-semibold">
                      Wkts
                    </th>
                    <th scope="col" className="pb-2.5 font-semibold">
                      Best
                    </th>
                    <th scope="col" className="pb-2.5 font-semibold">
                      Econ
                    </th>
                    <th scope="col" className="pb-2.5 font-semibold">
                      MVP
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {page.tournaments.map((x) => {
                    const l = statLines(x.stats);
                    const v = (rows: { l: string; v: string }[], key: string) =>
                      rows.find((r) => r.l === key)?.v ?? "–";
                    return (
                      <tr key={x.gameId} className="border-t border-divider">
                        <td className="py-3 text-left">
                          <Link
                            href={`/cricket/players/${page.id}?t=${x.gameId}`}
                            className="font-semibold text-ink no-underline"
                          >
                            {x.name}
                          </Link>
                          <span className="block text-[12.5px] text-muted">{x.team}</span>
                        </td>
                        <td className="py-3 text-muted-2">{x.stats.matches}</td>
                        <td className="py-3 font-semibold">{x.stats.runs}</td>
                        <td className="py-3 text-muted-2">{v(l.batting, "Highest")}</td>
                        <td className="py-3 text-muted-2">{v(l.batting, "Strike rate")}</td>
                        <td className="py-3 font-semibold">{x.stats.wickets}</td>
                        <td className="py-3 text-muted-2">{v(l.bowling, "Best")}</td>
                        <td className="py-3 text-muted-2">{v(l.bowling, "Economy")}</td>
                        <td className="py-3 text-muted-2">{x.mvp.total}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {page.career && (
          <section
            aria-labelledby="career"
            className="flex flex-col gap-2.5 rounded-card border border-border p-4 md:p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="career" className="m-0 text-[17px] font-bold md:text-[18px]">
                Your career
              </h2>
              <span className="text-[12.5px] text-muted">Only you see this</span>
            </div>
            <dl className="m-0 grid grid-cols-3 gap-2 md:grid-cols-6 md:gap-2.5">
              {[
                [`Your ${name}`, String(page.career.rating)],
                ["Matches", String(page.career.matches)],
                ["Seasons", String(page.career.seasons)],
                ["Runs", String(page.career.runs)],
                ["Wickets", String(page.career.wickets)],
                ["Catches", String(page.career.catches)],
              ].map(([l, v]) => (
                <div
                  key={l}
                  className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-surface px-3 py-2.5"
                >
                  <dt className="truncate text-[12.5px] text-muted">{l}</dt>
                  <dd className="m-0 text-[18px] font-bold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="m-0 text-[13px] text-muted">
              Your past seasons
              {page.career.here
                ? `, with ${page.career.here} ${page.career.here === 1 ? "match" : "matches"} here added`
                : ""}
              . Your {name} itself comes from those past seasons.
            </p>
          </section>
        )}
      </main>
    </>
  );
}
