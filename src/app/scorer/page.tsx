import Link from "next/link";
import { AppHeader } from "@/components/shell/app-header";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDay, formatTime, formatWhen } from "@/lib/format";
import { requirePerson } from "@/lib/guards";
import { getScorerHome } from "@/lib/queries/scorer";

// Mocks: Scorer-Home.dc.html (phone), W-Scorer-Home.dc.html (web).
export default async function ScorerPage() {
  const viewer = await requirePerson();
  const home = await getScorerHome(viewer);
  const firstName = viewer.name.split(/\s+/)[0];
  const mine = home.live.length + home.upNext.length + home.doneToday.length;
  const empty = !mine && !home.others.length;
  const startButton =
    "inline-flex h-11 shrink-0 items-center rounded-[10px] bg-brand px-[18px] text-[14px] font-bold text-white";
  const takeOverButton =
    "inline-flex h-11 shrink-0 items-center rounded-[10px] border border-border-strong bg-white px-[18px] text-[14px] font-bold text-ink";

  return (
    <>
      <AppHeader mode="scorer" />
      <main className="mx-auto flex max-w-[1040px] flex-col gap-[26px] leading-[normal] text-ink px-5 py-6 md:gap-10 md:px-8 md:pt-12 md:pb-20">
        <div>
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:text-[36px]">
            Matches to score
          </h1>
          <p className="mt-1.5 mb-0 text-[14px] text-muted md:mt-2 md:text-[15px]">
            Assigned to you, {firstName}
            <span className="hidden md:inline">. Start a match when the players are ready.</span>
          </p>
          {/* Subscribe to them (§13, 9 Dec): not in the mock. */}
          <Link
            href="/calendar"
            className="mt-1 inline-flex h-11 items-center text-sm font-semibold no-underline"
          >
            Sync to calendar
          </Link>
        </div>

        {empty && <EmptyState>No matches to score right now.</EmptyState>}
        {!mine && !empty && <EmptyState>No matches assigned to you right now.</EmptyState>}

        {home.live.map((m) => (
          <Link
            key={m.id}
            href={`/scorer/matches/${m.id}`}
            className="flex flex-col gap-3 rounded-[20px] bg-brand p-5 text-white md:flex-row md:flex-wrap md:items-center md:gap-6 md:rounded-[22px] md:px-8 md:py-7"
          >
            <span className="flex flex-col gap-3 md:min-w-[260px] md:flex-1 md:gap-0">
              <span className="flex items-center gap-2 text-[13px] font-semibold">
                <span className="size-2 rounded-full bg-white" />
                Live · {m.game}
                {m.label ? ` ${m.label}` : ""}
                {m.venue ? ` · ${m.venue}` : ""}
              </span>
              <span className="text-[24px] font-bold md:mt-2.5 md:text-[32px] md:tracking-[-0.02em]">
                {m.who}
              </span>
              <span className="hidden text-[15px] tabular-nums text-white/90 md:mt-1.5 md:block">
                {m.cricket ?? (
                  <>
                    Rounds {m.games[0]}–{m.games[1]}
                    {m.current &&
                      ` · round ${m.games[0] + m.games[1] + 1} at ${m.current.a}–${m.current.b}`}
                  </>
                )}
              </span>
            </span>
            <span className="flex items-center justify-between md:contents">
              <span className="text-[15px] tabular-nums text-white/90 md:hidden">
                {m.cricket ?? (
                  <>
                    Rounds {m.games[0]}–{m.games[1]}
                    {m.current && ` · ${m.current.a}–${m.current.b}`}
                  </>
                )}
              </span>
              <span className="inline-flex h-11 items-center rounded-[10px] bg-white px-4 text-[14px] font-bold text-brand-dark md:h-[52px] md:rounded-xl md:px-6 md:text-[15px]">
                <span className="md:hidden">Resume</span>
                <span className="hidden md:inline">Resume scoring</span>
              </span>
            </span>
          </Link>
        ))}

        {home.upNext.length > 0 && (
          <section aria-labelledby="up" className="flex flex-col gap-2.5 md:gap-0">
            <h2
              id="up"
              className="m-0 text-[15px] font-bold text-muted-2 md:mb-2 md:text-[20px] md:text-ink"
            >
              Up next
            </h2>
            {home.upNext.map((m) => {
              const where = [m.game + (m.label ? ` · ${m.label}` : ""), m.venue]
                .filter(Boolean)
                .join(" · ");
              const href = `/scorer/matches/${m.id}`;
              return (
                <div key={m.id}>
                  {/* Phone card */}
                  {m.startable ? (
                    <div className="flex flex-col gap-3 rounded-[18px] border border-border p-[18px] md:hidden">
                      <span className="text-[13px] text-muted">{where}</span>
                      <span className="text-[20px] font-bold">{m.who}</span>
                      <span className="flex items-center justify-between">
                        <b className="text-[15px]">
                          {m.scheduledAt ? formatWhen(m.scheduledAt) : ""}
                        </b>
                        <Link href={href} className={startButton}>
                          Start match
                        </Link>
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3 rounded-[18px] border border-border p-[18px] md:hidden">
                      <span>
                        <span className="block text-[13px] text-muted">{where}</span>
                        <span className="mt-1.5 block text-[18px] font-bold">{m.who}</span>
                        {m.reported && <Reported />}
                      </span>
                      {m.scheduledAt && (
                        <b className="text-right text-[14px] whitespace-nowrap">
                          {formatDay(m.scheduledAt)}
                          <br />
                          <span className="font-medium text-muted">
                            {formatTime(m.scheduledAt)}
                          </span>
                        </b>
                      )}
                    </div>
                  )}
                  {/* Web row */}
                  <div className="hidden grid-cols-[200px_minmax(0,1fr)_160px_150px] items-center gap-4 border-t border-divider py-[18px] md:grid">
                    <span className="text-[15px] font-bold">
                      {m.scheduledAt ? formatWhen(m.scheduledAt) : ""}
                    </span>
                    <span>
                      <span className="block text-[17px] font-semibold">{m.who}</span>
                      <span className="mt-0.5 block text-[13.5px] text-muted">
                        {m.game}
                        {m.label ? ` · ${m.label}` : ""}
                      </span>
                    </span>
                    <span className="text-[14px] text-muted">{m.venue}</span>
                    {m.startable ? (
                      <Link href={href} className={`${startButton} justify-self-end`}>
                        Start match
                      </Link>
                    ) : (
                      <span className="justify-self-end text-right text-[14px] text-muted">
                        {m.reported ? (
                          <Reported />
                        ) : m.waitingFor ? (
                          `Waiting for ${m.waitingFor}`
                        ) : (
                          ""
                        )}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* Any scorer may pick up any match (21 Dec). Not in the mocks: built from Up next. */}
        {home.others.length > 0 && (
          <section aria-labelledby="others" className="flex flex-col gap-2.5 md:gap-0">
            <h2
              id="others"
              className="m-0 text-[15px] font-bold text-muted-2 md:text-[20px] md:text-ink"
            >
              Other matches today
            </h2>
            <p className="mt-[-4px] mb-0 text-[13px] text-muted md:mt-1 md:mb-2 md:text-[14px]">
              Any scorer can start one, and it moves to your list.
            </p>
            {home.others.map((m) => {
              const where = [m.game + (m.label ? ` · ${m.label}` : ""), m.venue]
                .filter(Boolean)
                .join(" · ");
              const href = `/scorer/matches/${m.id}`;
              const status = m.live
                ? m.cricket
                  ? `Live · ${m.cricket}`
                  : `Live · rounds ${m.games[0]}–${m.games[1]}${m.current ? ` · ${m.current.a}–${m.current.b}` : ""}`
                : m.scheduledAt
                  ? formatTime(m.scheduledAt)
                  : "";
              const scorer = m.live
                ? `${m.scorer ?? "Someone"} is scoring`
                : m.scorer
                  ? `Scorer: ${m.scorer}`
                  : "No scorer yet";
              const action = m.live ? (
                <Link href={href} className={takeOverButton}>
                  Take over
                </Link>
              ) : m.startable ? (
                <Link href={href} className={startButton}>
                  Start match
                </Link>
              ) : null;
              return (
                <div key={m.id}>
                  {/* Phone card */}
                  <div className="flex flex-col gap-3 rounded-[18px] border border-border p-[18px] md:hidden">
                    <span className="text-[13px] text-muted">{where}</span>
                    <span className="text-[18px] font-bold">{m.who}</span>
                    <span className="flex items-center justify-between gap-3">
                      <span className="min-w-0">
                        <b
                          className={`block text-[14px] tabular-nums ${m.live ? "text-live-dark" : ""}`}
                        >
                          {status}
                        </b>
                        <span className="mt-0.5 block text-[13px] text-muted">{scorer}</span>
                        {m.reported && <Reported />}
                      </span>
                      {action}
                    </span>
                  </div>
                  {/* Web row */}
                  <div className="hidden grid-cols-[200px_minmax(0,1fr)_160px_150px] items-center gap-4 border-t border-divider py-[18px] md:grid">
                    <span
                      className={`text-[15px] font-bold tabular-nums ${m.live ? "text-live-dark" : ""}`}
                    >
                      {status}
                    </span>
                    <span>
                      <span className="block text-[17px] font-semibold">{m.who}</span>
                      <span className="mt-0.5 block text-[13.5px] text-muted">
                        {m.game}
                        {m.label ? ` · ${m.label}` : ""}
                        {m.venue ? ` · ${m.venue}` : ""}
                      </span>
                    </span>
                    <span className="text-[14px] text-muted">{scorer}</span>
                    {action ? (
                      <span className="justify-self-end">{action}</span>
                    ) : (
                      <span className="justify-self-end text-right text-[14px] text-muted">
                        {m.reported && <Reported />}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {home.doneToday.length > 0 && (
          <section aria-labelledby="done" className="flex flex-col">
            <h2
              id="done"
              className="mt-0 mb-1 text-[15px] font-bold text-muted-2 md:mb-2 md:text-[20px] md:text-ink"
            >
              Done today
            </h2>
            {home.doneToday.map((m) => (
              <div
                key={m.id}
                className="flex justify-between gap-3 border-t border-divider py-3.5 text-[15px] md:py-[18px] md:text-[16px]"
              >
                <span>
                  <b className="font-semibold">{m.winner}</b> beat {m.loser} ·{" "}
                  <span className="md:hidden">{m.label ?? m.game}</span>
                  <span className="hidden md:inline">
                    {m.game}
                    {m.label ? ` ${m.label}` : ""}
                  </span>
                </span>
                <b className="tabular-nums">{m.cricket ?? `${m.games[0]}–${m.games[1]}`}</b>
              </div>
            ))}
          </section>
        )}
      </main>
    </>
  );
}

/** A reported no-show: the match waits for the admin, not for a start. */
function Reported() {
  return (
    <span className="mt-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-warn md:mt-0 md:justify-end">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-warn-dot" />
      Waiting for the organiser
    </span>
  );
}
