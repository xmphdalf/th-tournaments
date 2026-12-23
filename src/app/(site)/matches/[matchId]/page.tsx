import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCalendar } from "@/components/site/add-to-calendar";
import { AutoRefresh } from "@/components/site/auto-refresh";
import { AppHeader } from "@/components/shell/app-header";
import { MatchChip } from "@/components/ui/chip";
import { calendarLinks, type CalendarLinks } from "@/lib/calendar-links";
import { cn } from "@/lib/cn";
import { requireSession } from "@/lib/guards";
import { getMatchPage, type MatchPage } from "@/lib/queries/site";

// Mocks: design/mock/Match-Live.dc.html (live, upcoming, done, walkover states),
// Match-Carrom.dc.html, and the phone versions M-Match-*.dc.html.

const TONE = { ink: "text-ink", live: "text-live-dark", muted: "text-muted" } as const;

export default async function MatchPageRoute({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  const m = await getMatchPage(matchId, await requireSession());
  if (!m) notFound();
  const carrom = m.sport === "CARROM";
  const backHref = `/games/${m.gameId}`;
  const calendar = m.calendar ? await calendarLinks(m.id, m.calendar) : null;

  return (
    <>
      <AppHeader back={{ label: m.gameName, href: backHref }} />
      {m.status === "LIVE" && <AutoRefresh />}
      <main className="mx-auto flex max-w-[1104px] flex-col gap-5 px-5 pt-5 pb-8 leading-[normal] text-ink tabular-nums md:gap-8 md:px-8 md:pt-10 md:pb-20">
        <div className="flex flex-wrap items-center gap-2.5 md:gap-3.5">
          <Link
            href={backHref}
            className="hidden h-11 items-center text-[14px] font-medium text-muted no-underline hover:text-muted md:inline-flex"
          >
            &lt; {m.gameName}
          </Link>
          <span className="flex-1 text-[13.5px] text-muted md:flex-none md:grow md:text-right md:text-[14px]">
            <span className="md:hidden">{m.infoShort}</span>
            <span className="hidden md:inline">{m.info}</span>
          </span>
          <MatchChip status={m.status} className="h-[26px] text-[12px] md:h-7 md:text-[12.5px]" />
        </div>

        <Score m={m} carrom={carrom} calendar={calendar} />

        {carrom ? (
          <div className="grid gap-5 md:grid-cols-[repeat(auto-fit,minmax(380px,1fr))] md:gap-8">
            {m.games.length > 0 && <CarromGames m={m} />}
            {m.rounds && (
              <section aria-labelledby="rounds">
                <h2 id="rounds" className="m-0 mb-1.5 text-[17px] font-bold md:mb-2 md:text-[18px]">
                  {m.rounds.title}
                </h2>
                {m.rounds.rows.map((r) => (
                  <div
                    key={r.n}
                    className="flex justify-between border-t border-divider py-3 text-[14.5px] md:py-3.5 md:text-[15px]"
                  >
                    <span className="text-muted">{r.n}</span>
                    <b className="font-semibold">{r.text}</b>
                  </div>
                ))}
              </section>
            )}
          </div>
        ) : (
          m.games.length > 0 && <Games m={m} />
        )}

        {m.foot && (
          <p className="m-0 text-[13px] leading-[1.5] text-muted md:leading-[normal]">{m.foot}</p>
        )}
      </main>
    </>
  );
}

/*
 * The score panel puts names and score side by side from lg (1024px), not md: on a tablet held
 * upright (768 to 1023px) a long name ("Annapurneshwari") next to the big score ran into it,
 * so tablets keep the phone's names-above-score panel.
 */
function Side({ m, side, carrom }: { m: MatchPage; side: "a" | "b"; carrom: boolean }) {
  const name = side === "a" ? m.a : m.b;
  const bold = side === "a" ? m.boldA : m.boldB;
  const note = side === "a" ? m.noteA : m.noteB;
  const ini = side === "a" ? m.initialsA : m.initialsB;
  return (
    <div className="text-center">
      {!carrom && (
        <div className="mx-auto mb-3.5 hidden size-[72px] items-center justify-center rounded-full bg-white text-[22px] font-bold lg:flex">
          {ini}
        </div>
      )}
      <div className={cn("text-[20px] lg:text-[28px]", bold ? "font-bold" : "font-medium")}>
        {name}
      </div>
      {!carrom && (
        <div className="mt-1 h-4 text-[12px] font-semibold text-brand lg:mt-1.5 lg:h-[18px] lg:text-[13px]">
          {note}
        </div>
      )}
    </div>
  );
}

function Score({
  m,
  carrom,
  calendar,
}: {
  m: MatchPage;
  carrom: boolean;
  calendar: CalendarLinks | null;
}) {
  const number = m.scoreline && (
    <div className="text-[96px] leading-none font-extrabold tracking-[-0.04em] lg:text-[120px]">
      {m.scoreline.a}
      <span className="mx-3.5 font-normal text-faint lg:mx-4">:</span>
      {m.scoreline.b}
    </div>
  );
  const big = !m.scoreline && m.big && (
    <>
      <div className="text-center text-[30px] leading-[1.2] font-extrabold lg:hidden">
        {m.bigLines?.map((l) => (
          <div key={l}>{l}</div>
        ))}
      </div>
      <div className="hidden text-[44px] leading-[1.1] font-extrabold tracking-[-0.02em] lg:block">
        {m.big}
      </div>
    </>
  );
  return (
    <section
      aria-label="Score"
      className="flex flex-col items-center gap-[18px] rounded-3xl bg-surface px-5 py-7 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:items-center lg:gap-6 lg:rounded-[28px] lg:px-10 lg:py-12"
    >
      <div className="grid w-full grid-cols-2 lg:contents">
        <div className="lg:order-1">
          <Side m={m} side="a" carrom={carrom} />
        </div>
        <div className="lg:order-3">
          <Side m={m} side="b" carrom={carrom} />
        </div>
      </div>
      <div className="flex flex-col items-center gap-[18px] text-center lg:order-2 lg:block">
        {number}
        {big}
        <div className="text-[14px] text-muted lg:mt-3.5 lg:text-[15px]">{m.sub}</div>
      </div>
      {calendar && (
        <div className="lg:order-4 lg:col-span-3 lg:justify-self-center">
          <AddToCalendar google={calendar.google} ics={calendar.ics} />
        </div>
      )}
    </section>
  );
}

function dash(n: number | null) {
  return n === null ? "–" : String(n);
}

function Games({ m }: { m: MatchPage }) {
  return (
    <section aria-labelledby="games" className="flex flex-col">
      <h2 id="games" className="m-0 mb-1.5 text-[17px] font-bold md:mb-2 md:text-[18px]">
        Rounds
      </h2>
      {m.games.map((g) => (
        <div
          key={g.n}
          className="flex items-center gap-3 border-t border-divider py-3.5 md:grid md:grid-cols-[120px_1fr_1fr_140px] md:gap-4 md:py-4"
        >
          <span className="w-16 text-[13.5px] text-muted md:w-auto md:text-[14px]">{g.n}</span>
          <span className="flex-1 text-[16px] font-semibold md:hidden">
            {g.a === null ? "–" : `${g.a} – ${g.b}`}
          </span>
          <span
            className={cn(
              "hidden text-[17px] md:block",
              g.winner === "a" ? "font-bold" : "font-normal",
            )}
          >
            {m.a} {dash(g.a)}
          </span>
          <span
            className={cn(
              "hidden text-[17px] md:block",
              g.winner === "b" ? "font-bold" : "font-normal",
            )}
          >
            {m.b} {dash(g.b)}
          </span>
          <span
            className={cn(
              "text-[13.5px] font-semibold md:justify-self-end md:text-[14px]",
              TONE[g.tone],
            )}
          >
            {g.status}
          </span>
        </div>
      ))}
    </section>
  );
}

function CarromGames({ m }: { m: MatchPage }) {
  return (
    <section aria-labelledby="games">
      <h2 id="games" className="m-0 mb-1.5 text-[17px] font-bold md:mb-2 md:text-[18px]">
        Rounds
      </h2>
      {m.games.map((g) => (
        <div
          key={g.n}
          className="flex justify-between border-t border-divider py-3.5 text-[15px] md:py-4 md:text-[16px]"
        >
          <span className="text-muted md:text-[14px]">{g.n}</span>
          {m.pick ? null : (
            <>
              <span className="font-semibold md:hidden">
                {dash(g.a)} – {dash(g.b)}
              </span>
              <span className="hidden md:inline">
                {g.winner === "a" ? (
                  <b>
                    {m.a} {dash(g.a)}
                  </b>
                ) : (
                  `${m.a} ${dash(g.a)}`
                )}{" "}
                –{" "}
                {g.winner === "b" ? (
                  <b>
                    {dash(g.b)} {m.b}
                  </b>
                ) : (
                  `${dash(g.b)} ${m.b}`
                )}
              </span>
            </>
          )}
          <span className={cn("font-semibold md:text-[14px]", TONE[g.tone])}>{g.status}</span>
        </div>
      ))}
    </section>
  );
}
