import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/site/auto-refresh";
import { BracketCard, BracketColumns } from "@/components/site/bracket";
import { MatchList } from "@/components/site/match-list";
import { AppHeader } from "@/components/shell/app-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ScrollRow } from "@/components/ui/scroll-row";
import { SportTile } from "@/components/ui/sport";
import { cn } from "@/lib/cn";
import { requireSession } from "@/lib/guards";
import { formatCalendarDate, formatDate, agree } from "@/lib/format";
import { getGamePage, type GamePage, type Leader, type TableRow } from "@/lib/queries/site";
import type { TieBreak } from "@/lib/standings";

// Mocks: Game-TT.dc.html (bracket layout, also used for Foosball),
// Game-Carrom.dc.html (table layout, also used for Pickleball), M-Game-TT, M-Game-Carrom.

const FORMAT: Record<string, string> = {
  KNOCKOUT: "knockout",
  GROUPS_THEN_KNOCKOUT: "groups, then knockout",
  ROUND_ROBIN: "everyone plays everyone",
  ROUND_ROBIN_THEN_FINAL: "everyone plays everyone, top 2 in the final",
  GROUPS: "groups",
};

const TIE_WORD: Record<Exclude<TieBreak, "UNDECIDED">, string> = {
  TURNED_UP: "turning up for their matches",
  NET_RUN_RATE: "net run rate",
  HEAD_TO_HEAD: "head-to-head",
  GAMES: "rounds +/−",
  POINTS: "point difference",
};

export default async function GamePageRoute({
  params,
  searchParams,
}: {
  params: Promise<{ gameId: string }>;
  searchParams: Promise<{ round?: string; view?: string }>;
}) {
  const { gameId } = await params;
  const { round, view: viewParam } = await searchParams;
  const g = await getGamePage(gameId, await requireSession());
  if (!g) notFound();
  // Bracket (or Table) is the default view; Groups, Teams, Stats and Rules come from ?view=.
  const view: View =
    viewParam === "rules"
      ? "rules"
      : viewParam === "groups" && g.hasGroups
        ? "groups"
        : (viewParam === "teams" || viewParam === "stats") && g.cricket
          ? viewParam
          : "main";

  return (
    <>
      <AppHeader back={{ label: g.backLabel, href: g.backHref }} />
      {g.anyLive && <AutoRefresh />}
      <main className="mx-auto flex max-w-[1104px] flex-col gap-6 px-5 pt-5 pb-8 leading-[normal] text-ink md:gap-9 md:px-8 md:pt-10 md:pb-20">
        <Header g={g} view={view} />
        {g.layout === "not-set-up" && (
          <EmptyState>
            {g.startsOn ? `Starts ${formatCalendarDate(g.startsOn)}` : "Not set up yet"}
          </EmptyState>
        )}
        {view === "rules" && <Rules g={g} />}
        {view === "groups" && <Tables g={g} />}
        {view === "teams" && g.cricket && <Teams c={g.cricket} />}
        {view === "stats" && g.cricket && <Stats c={g.cricket} />}
        {view === "main" && g.layout === "bracket" && <Bracket g={g} round={round} />}
        {view === "main" && g.layout === "table" && <Tables g={g} />}
        {g.layout !== "not-set-up" && (view === "main" || view === "groups") && (
          <MatchList rows={g.matches} third={g.layout === "bracket" ? "round" : "venue"} />
        )}
      </main>
    </>
  );
}

type View = "main" | "groups" | "teams" | "stats" | "rules";

function Header({ g, view }: { g: GamePage; view: View }) {
  const format = g.format ? FORMAT[g.format] : null;
  const capital = format ? format[0]!.toUpperCase() + format.slice(1) : null;
  const table = g.layout === "table";
  // A cricket game is teams only, so its line starts with the count ("4 teams").
  const entry = g.entryType === "TEAM" ? null : g.entryType === "DOUBLES" ? "Doubles" : "Singles";
  const played = table && g.groupTotal ? `${g.played} of ${g.groupTotal}` : null;
  const desktopLine = [entry, g.entryWord, table ? format : capital, played && `${played} played`]
    .filter(Boolean)
    .join(" · ");
  const phoneLine = table
    ? [g.entryWord, format?.replace(/, top 2 in the final$/, ""), played]
        .filter(Boolean)
        .join(" · ")
    : [entry, g.entryWord, format].filter(Boolean).join(" · ");

  // Cricket adds its squads and leaderboards (25 Dec).
  const cricket: { label: string; key: View }[] = g.cricket
    ? [
        { label: "Teams", key: "teams" },
        { label: "Stats", key: "stats" },
      ]
    : [];
  const views: { label: string; key: View }[] =
    g.layout === "bracket"
      ? [
          { label: "Bracket", key: "main" },
          ...(g.hasGroups ? [{ label: "Groups", key: "groups" as const }] : []),
          ...cricket,
          { label: "Rules", key: "rules" },
        ]
      : g.layout === "table"
        ? [{ label: "Table", key: "main" }, ...cricket, { label: "Rules", key: "rules" }]
        : [];
  const viewHref = (key: View) =>
    key === "main" ? `/games/${g.id}` : `/games/${g.id}?view=${key}`;

  const pills = (className: string) => (
    <nav aria-label="Event" className={className}>
      {g.events.map((e) => (
        <Link
          key={e.href}
          href={e.href}
          aria-current={e.current ? "page" : undefined}
          className={cn(
            "inline-flex h-11 items-center rounded-full px-3.5 text-[13.5px] font-semibold no-underline md:h-9",
            e.current
              ? "bg-ink text-white hover:text-white"
              : "border border-border text-muted-2 hover:text-muted-2",
          )}
        >
          {e.label}
        </Link>
      ))}
    </nav>
  );

  return (
    <>
      <div className="flex flex-col gap-[18px]">
        <Link
          href={g.backHref}
          className="hidden text-[14px] font-medium text-muted no-underline hover:text-muted md:block"
        >
          &lt; {g.backLabel}
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-3.5 md:gap-4">
            <SportTile
              sport={g.sport}
              size="header"
              className="size-12 rounded-[14px] md:size-14 md:rounded-2xl"
            />
            <div>
              <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:text-[32px]">
                {g.name}
              </h1>
              <div className="mt-0.5 text-[13px] text-muted md:mt-1 md:text-[14px]">
                <span className="md:hidden">{phoneLine}</span>
                <span className="hidden md:inline">{desktopLine}</span>
              </div>
              {g.sport === "CRICKET" && (
                <Link
                  href="/cricket"
                  className="mt-1 inline-flex min-h-11 items-center text-[13.5px] font-semibold text-brand no-underline md:min-h-0 md:text-[14px]"
                >
                  Your cricket card &gt;
                </Link>
              )}
              {g.auction && (
                <Link
                  href={`/games/${g.id}/auction`}
                  className="mt-1 ml-4 inline-flex min-h-11 items-center text-[13.5px] font-semibold text-brand no-underline md:min-h-0 md:text-[14px]"
                >
                  {g.auction === "LIVE"
                    ? "Auction · live"
                    : g.auction === "DONE"
                      ? "Auction results"
                      : "Players for the auction"}{" "}
                  &gt;
                </Link>
              )}
              {g.events.length > 1 && pills("mt-3 hidden gap-2 md:flex")}
            </div>
          </div>
          {views.length > 0 && (
            <nav aria-label="View" className="hidden gap-1 rounded-xl bg-chip p-1 md:flex">
              {views.map((v) => (
                <Link
                  key={v.key}
                  href={viewHref(v.key)}
                  aria-current={v.key === view ? "page" : undefined}
                  className={cn(
                    "inline-flex h-9 items-center rounded-[9px] px-4 text-[14px] font-semibold no-underline",
                    v.key === view
                      ? "bg-white text-brand shadow-[0_1px_2px_rgba(31,34,51,0.1)]"
                      : "text-muted-2 hover:text-muted-2",
                  )}
                >
                  {v.label}
                </Link>
              ))}
            </nav>
          )}
        </div>
      </div>
      {g.events.length > 1 && pills("-mt-2 flex flex-wrap gap-2 md:hidden")}
      {views.length > 0 && (
        <nav
          aria-label="View"
          className="grid gap-1 rounded-xl bg-chip p-1 md:hidden"
          style={{ gridTemplateColumns: `repeat(${views.length}, minmax(0, 1fr))` }}
        >
          {views.map((v) => (
            <Link
              key={v.key}
              href={viewHref(v.key)}
              aria-current={v.key === view ? "page" : undefined}
              className={cn(
                "flex h-11 items-center justify-center rounded-[9px] text-[14px] font-semibold no-underline",
                v.key === view
                  ? "bg-white text-brand shadow-[0_1px_2px_rgba(31,34,51,0.1)]"
                  : "text-muted-2 hover:text-muted-2",
              )}
            >
              {v.label}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}

/** The Rules view: the sport's rules (req §7), the format, and how standings and walkovers count. */
function Rules({ g }: { g: GamePage }) {
  const format = g.format ? FORMAT[g.format] : null;
  const groups = g.format !== null && g.format !== "KNOCKOUT";
  const items = (
    g.sport === "CRICKET"
      ? [
          g.rulesLine + ".",
          format && `Format: ${format}.`,
          "A wide or a no-ball gives 1 run and is bowled again. Byes and leg byes go to the team.",
          "A tie goes to a super over: one over a side, two wickets. A tied super over is played again.",
          groups &&
            "A win is 2 points. Ties are broken by turning up for matches, then net run rate (a side bowled out counts its full overs), then results between the tied teams. Still level: a play-off.",
          "A walkover counts as a win (2 pts) and leaves the net run rate as it is.",
          "Scorers can score in Simple (runs and wickets) or Detailed (who bats and bowls, for the scorecards); both give the same score.",
        ]
      : [
          g.rulesLine + ".",
          format && `Format: ${format}.`,
          groups &&
            "A win is 2 points. Ties are broken by turning up for matches, then results between the tied players, then rounds +/−, then point difference. Still level: a play-off.",
          "A walkover counts as a win (2 pts). Rounds are recorded as won without playing (1–0 or 2–0, depending on the format), and no points are recorded.",
          "Scorers can score in Simple or Detailed; both give the same result.",
        ]
  ).filter(Boolean) as string[];
  return (
    <section aria-label="Rules" className="flex flex-col gap-3">
      <h2 className="m-0 text-[17px] font-bold">Rules</h2>
      <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-[15px] leading-normal text-ink-2">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </section>
  );
}

function Bracket({ g, round }: { g: GamePage; round?: string }) {
  if (!g.bracket.length) return null;
  // Phone: one round at a time; the first round that isn't finished, unless one is picked.
  const open = g.bracket.find((c) => c.cards.some((card) => !/ · (Done|Walkover)/.test(card.note)));
  const picked = g.bracket.find((c) => String(c.round) === round) ?? open ?? g.bracket[0]!;
  const next = g.bracket.find((c) => c.round > picked.round);
  return (
    <>
      <BracketColumns columns={g.bracket} />
      <section aria-label="Bracket" className="flex flex-col gap-3 md:hidden">
        <ScrollRow label="Stage">
          {g.bracket.map((c) => (
            <Link
              key={c.round}
              href={`/games/${g.id}?round=${c.round}`}
              aria-current={c.round === picked.round ? "page" : undefined}
              scroll={false}
              className={cn(
                "inline-flex h-11 items-center rounded-full px-3.5 text-[13.5px] font-semibold no-underline",
                c.round === picked.round
                  ? "bg-ink text-white hover:text-white"
                  : "border border-border bg-white text-muted-2 hover:text-muted-2",
              )}
            >
              {c.tab}
            </Link>
          ))}
        </ScrollRow>
        {picked.cards.map((c) => (
          <div key={c.id} className="flex flex-col gap-1.5">
            <BracketCard card={c} />
            {c.next && <p className="m-0 px-1 text-[13px] text-muted">{c.next}</p>}
          </div>
        ))}
        <p className="m-0 text-[13px] text-muted">
          Swipe or tap a round.
          {next &&
            !next.done &&
            ` Winners go on to the ${next.tab.toLowerCase()}${
              next.startsAt ? ` on ${formatDate(next.startsAt)}` : ""
            }.`}
        </p>
      </section>
    </>
  );
}

function sign(n: number) {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0";
}

/** "Rahul is ahead of Pooja on rounds +/−." for each place a tie-break decided. */
function tieNotes(rows: TableRow[]): string[] {
  const notes: string[] = [];
  rows.forEach((r, i) => {
    const next = rows[i + 1];
    // The rule that put this row above the next one (9 Dec: per neighbour, not per row).
    const by = r.tieWithNext;
    if (!next || next.points !== r.points || !by || by === "UNDECIDED") return;
    notes.push(`${r.name} ${agree(r.name, "is", "are")} ahead of ${next.name} on ${TIE_WORD[by]}.`);
  });
  return notes;
}

function Tables({ g }: { g: GamePage }) {
  const multi = g.tables.length > 1;
  const finalNote =
    g.format === "ROUND_ROBIN_THEN_FINAL" && g.finalAt
      ? ` Top 2 play the final on ${formatDate(g.finalAt)}.`
      : "";
  const player = g.entryType === "DOUBLES" ? "Pair" : g.entryType === "TEAM" ? "Team" : "Player";
  const cricket = g.sport === "CRICKET";
  return (
    <>
      {g.tables.map((t) => {
        const notes = tieNotes(t.rows).join(" ");
        return (
          <section key={t.group ?? "all"} aria-label={t.group ? `Group ${t.group}` : "Standings"}>
            {multi && t.group && (
              <h2 className="m-0 mb-3 text-[18px] font-bold md:text-[20px]">Group {t.group}</h2>
            )}
            <table className="w-full border-collapse tabular-nums">
              <thead>
                <tr className="text-right text-[12.5px] text-muted md:text-[13px]">
                  <th scope="col" className="w-7 pb-2.5 text-left font-semibold md:w-10 md:pb-3">
                    #
                  </th>
                  <th scope="col" className="pb-2.5 text-left font-semibold md:pb-3">
                    {player}
                  </th>
                  <th scope="col" className="w-10 pb-2.5 font-semibold md:w-20 md:pb-3">
                    <abbr title="Played" className="no-underline md:hidden">
                      P
                    </abbr>
                    <span className="hidden md:inline">Played</span>
                  </th>
                  <th scope="col" className="w-10 pb-2.5 font-semibold md:w-20 md:pb-3">
                    <abbr title="Won" className="no-underline md:hidden">
                      W
                    </abbr>
                    <span className="hidden md:inline">Won</span>
                  </th>
                  <th scope="col" className="hidden w-20 pb-3 font-semibold md:table-cell">
                    Lost
                  </th>
                  <th
                    scope="col"
                    className={cn(
                      "pb-2.5 font-semibold md:w-[100px] md:pb-3",
                      cricket ? "w-[76px]" : "w-11",
                    )}
                  >
                    {cricket ? (
                      <abbr title="Net run rate" className="no-underline">
                        NRR
                      </abbr>
                    ) : (
                      <>
                        <abbr title="Rounds won minus lost" className="no-underline md:hidden">
                          +/−
                        </abbr>
                        <span className="hidden md:inline">Rounds +/−</span>
                      </>
                    )}
                  </th>
                  <th scope="col" className="w-12 pb-2.5 font-semibold md:w-20 md:pb-3">
                    <span className="md:hidden">Pts</span>
                    <span className="hidden md:inline">Points</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {t.rows.map((r) => (
                  <tr
                    key={r.entryId}
                    className="border-t border-divider text-right text-[15.5px] md:text-[16px]"
                  >
                    <td className="py-[15px] text-left font-bold md:py-[18px]">{r.rank}</td>
                    <td className="py-[15px] text-left md:py-[18px]">
                      <span className={cn("font-semibold", r.withdrawn && "text-muted")}>
                        {r.name}
                      </span>
                      {r.live && (
                        <span className="ml-2 text-[11px] font-bold text-live-dark md:ml-2.5 md:text-[12px]">
                          Live
                        </span>
                      )}
                    </td>
                    <td className="py-[15px] text-muted-2 md:py-[18px]">{r.played}</td>
                    <td className="py-[15px] text-muted-2 md:py-[18px]">{r.won}</td>
                    <td className="hidden py-[18px] text-muted-2 md:table-cell">{r.lost}</td>
                    <td className="py-[15px] pl-2 whitespace-nowrap text-muted-2 md:py-[18px]">
                      {cricket ? r.nrrText : sign(r.gamesDiff)}
                    </td>
                    <td className="py-[15px] font-extrabold md:py-[18px]">{r.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2.5 mb-0 text-[13px] text-muted md:mt-3">
              <span className="md:hidden">2 points a win.</span>
              <span className="hidden md:inline">2 points per win.</span>{" "}
              {cricket
                ? "Ties: turning up for matches, then net run rate, then results between the tied."
                : "Ties: turning up for matches, then results between the tied, then rounds +/−, then point difference."}
              {finalNote}
              {notes && ` ${notes}`}
            </p>
          </section>
        );
      })}
    </>
  );
}

/** Cricket: every team and its squad (25 Dec). */
function Teams({ c }: { c: NonNullable<GamePage["cricket"]> }) {
  return (
    <section aria-labelledby="teams" className="flex flex-col gap-3 md:gap-4">
      <h2 id="teams" className="m-0 text-[18px] font-bold md:text-[20px]">
        Teams
      </h2>
      <ul className="m-0 grid list-none gap-2.5 p-0 md:grid-cols-[repeat(auto-fill,minmax(240px,1fr))] md:gap-3">
        {c.teams.map((t) => (
          <li key={t.id} className="flex flex-col gap-2 rounded-card border border-border p-4">
            <span className="flex items-baseline justify-between gap-3">
              <span className={cn("text-[16px] font-bold", t.out && "text-muted")}>{t.name}</span>
              <span className="text-[13px] text-muted tabular-nums">
                {t.out ? "Withdrew" : `${t.players.length} players`}
              </span>
            </span>
            <span className="flex flex-wrap gap-x-1 text-[14px] leading-[1.7] text-muted-2">
              {t.players.map((p, i) => (
                <span key={p.id || i}>
                  {p.id ? (
                    <Link href={`/cricket/players/${p.id}`} className="text-ink-2 no-underline">
                      {p.name}
                    </Link>
                  ) : (
                    p.name
                  )}
                  {i < t.players.length - 1 ? "," : ""}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One leaderboard: a name links to the player's stats, a one-match record to the match. */
function Board({
  title,
  rows,
  empty = "None yet.",
}: {
  title: string;
  rows: Leader[];
  empty?: string;
}) {
  const id = title.toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-1.5 md:gap-2">
      <h3 id={id} className="m-0 text-[16px] font-bold md:text-[17px]">
        {title}
      </h3>
      {rows.length ? (
        <ol className="m-0 list-none p-0">
          {rows.map((r, i) => (
            <li
              key={`${r.id}-${i}`}
              className="flex items-center gap-3 border-t border-divider py-2.5 md:py-3"
            >
              <span className="w-5 flex-none text-[14px] font-bold text-muted tabular-nums">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">
                  <Link href={`/cricket/players/${r.id}`} className="text-ink no-underline">
                    {r.name}
                  </Link>{" "}
                  <span className="font-normal text-muted">· {r.team}</span>
                </span>
                <span className="mt-0.5 block truncate text-[13px] text-muted tabular-nums">
                  {r.detail}
                </span>
              </span>
              {r.matchId ? (
                <Link
                  href={`/matches/${r.matchId}`}
                  className="flex-none text-[16px] font-extrabold text-ink tabular-nums no-underline"
                >
                  {r.value}
                </Link>
              ) : (
                <span className="flex-none text-[16px] font-extrabold tabular-nums">{r.value}</span>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="m-0 border-t border-divider pt-2.5 text-[14px] text-muted">{empty}</p>
      )}
    </section>
  );
}

/**
 * Cricket's stats (25 Dec): most valuable players (overall, by the bat, by the ball), batting,
 * bowling and fielding records, and each team's totals. From matches scored in Detailed.
 */
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

function Stats({ c }: { c: NonNullable<GamePage["cricket"]> }) {
  if (!c.scored)
    return <EmptyState>Runs and wickets show here once matches are scored in Detailed.</EmptyState>;
  const group = (title: string, children: React.ReactNode, cols = "md:grid-cols-2") => (
    <section className="flex flex-col gap-3 md:gap-4">
      <h2 className="m-0 text-[18px] font-bold md:text-[20px]">{title}</h2>
      <div className={cn("grid gap-6 md:gap-x-10 md:gap-y-8", cols)}>{children}</div>
    </section>
  );
  return (
    <div className="flex flex-col gap-9 md:gap-12">
      {group(
        "Most valuable players",
        <>
          <Board title="Overall" rows={c.mvp} />
          <Board title="By the bat" rows={c.mvpBat} />
          <Board title="By the ball" rows={c.mvpBall} />
        </>,
        "md:grid-cols-2 lg:grid-cols-3",
      )}
      <p className="-mt-6 m-0 text-[13px] leading-[1.55] text-muted md:-mt-8">
        Points: 1 a run, 1 more for a four and 2 more for a six, 8 for a 30 and 8 more for a 50; 20
        a wicket, 8 a maiden and 8 for 3 wickets in an innings; 8 a catch, 12 a run out or stumping.
      </p>
      {group(
        "Batting",
        <>
          <Board title="Most runs" rows={c.batting} />
          <Board title="Highest scores" rows={c.knocks} />
          <Board
            title="Best strike rate"
            rows={c.strikeRates}
            empty="Nobody has faced 10 balls yet."
          />
          <Board title="Most sixes" rows={c.sixes} />
          <Board title="Most fours" rows={c.fours} />
        </>,
      )}
      {group(
        "Bowling and fielding",
        <>
          <Board title="Most wickets" rows={c.bowling} />
          <Board title="Best bowling" rows={c.spells} />
          <Board title="Best economy" rows={c.economies} empty="Nobody has bowled 2 overs yet." />
          <Board title="Most dismissals in the field" rows={c.fielding} />
        </>,
      )}
      <section aria-labelledby="team-stats" className="flex flex-col gap-3 md:gap-4">
        <h2 id="team-stats" className="m-0 text-[18px] font-bold md:text-[20px]">
          Team stats
        </h2>
        {/* Phones: a card per team, so nothing runs off the right edge (25 Dec). */}
        <ul className="m-0 flex list-none flex-col p-0 md:hidden">
          {c.teamTable.map((t) => (
            <li key={t.id} className="border-t border-divider py-3">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-[15px] font-semibold">{t.name}</span>
                <span className="flex-none text-[13px] text-muted tabular-nums">
                  {n(t.matches, "match", "matches")}
                </span>
              </span>
              <dl className="m-0 mt-2 grid grid-cols-3 gap-x-3 gap-y-2 text-[14px] tabular-nums">
                {(
                  [
                    ["Runs/wkts", t.scored],
                    ["Run rate", t.runRate],
                    ["Conceded", t.against],
                    ["Sixes", String(t.sixes)],
                    ["High", t.highest],
                    ["Low", t.lowest],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-[12px] text-muted">{label}</dt>
                    <dd className="m-0 font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <table className="w-full border-collapse text-right text-[14.5px] tabular-nums md:text-[15px]">
            <thead>
              <tr className="text-[12.5px] text-muted md:text-[13px]">
                <th scope="col" className="pb-2.5 text-left font-semibold">
                  Team
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  <abbr title="Matches" className="no-underline">
                    P
                  </abbr>
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  Runs/wkts
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  <abbr title="Run rate" className="no-underline">
                    RR
                  </abbr>
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  <abbr title="Runs per over given away" className="no-underline">
                    Conceded
                  </abbr>
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  High
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  Low
                </th>
                <th scope="col" className="pb-2.5 font-semibold">
                  6s
                </th>
              </tr>
            </thead>
            <tbody>
              {c.teamTable.map((t) => (
                <tr key={t.id} className="border-t border-divider">
                  <td className="py-3 text-left font-semibold">{t.name}</td>
                  <td className="py-3 text-muted-2">{t.matches}</td>
                  <td className="py-3">{t.scored}</td>
                  <td className="py-3">{t.runRate}</td>
                  <td className="py-3 text-muted-2">{t.against}</td>
                  <td className="py-3 text-muted-2">{t.highest}</td>
                  <td className="py-3 text-muted-2">{t.lowest}</td>
                  <td className="py-3 text-muted-2">{t.sixes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
