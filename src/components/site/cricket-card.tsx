import { cn } from "@/lib/cn";
import { LogoMark } from "@/components/ui/logo";
import { TOP_TH_SCORE, type Ball, type CricketCard as Card } from "@/lib/cricket/cards";

// Mock: design/mock/CricketCard.dc.html. Below md it's the "compact" tweak (phone), from md up the full card.

function BallDot({ t }: { t: Ball }) {
  const look =
    t === "W"
      ? "bg-ink text-white text-[13px] md:text-[14px]"
      : t === "RO"
        ? "bg-muted-2 text-white text-[11px]"
        : t === "6"
          ? "bg-brand text-white text-[15px]"
          : t === "wd"
            ? "bg-transparent text-muted text-[11px] shadow-[inset_0_0_0_1.5px_var(--color-ring)]"
            : cn(
                "bg-white text-[13px] shadow-[inset_0_0_0_1px_var(--color-border)] md:text-[14px]",
                t === "0" ? "text-muted" : "text-ink",
              );
  return (
    <span
      className={cn(
        "flex size-[34px] flex-none items-center justify-center rounded-full font-extrabold md:size-10",
        look,
      )}
    >
      {t}
    </span>
  );
}

const TROPHY = "M8 4h8v5a4 4 0 0 1-8 0zM12 13v4M8.5 20h7";

export function CricketCard({ card }: { card: Card }) {
  const mine = !!card.mine;
  const sub = mine ? "text-white/88" : "text-muted";
  return (
    <article
      className={cn(
        "relative flex flex-col gap-[18px] overflow-hidden rounded-[24px] p-6 tabular-nums md:min-h-[400px] md:gap-[22px] md:rounded-[28px] md:p-10",
        mine ? "bg-brand text-white" : "bg-surface text-ink",
      )}
    >
      {mine && (
        <LogoMark className="pointer-events-none absolute -top-10 -right-[50px] h-[287px] w-[260px] text-white opacity-[0.08]" />
      )}

      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex h-[26px] items-center rounded-full bg-white px-2.5 text-[12.5px] font-bold text-brand-dark">
          {card.chip}
        </span>
        <span className={cn("text-[13px] font-semibold", sub)}>{card.meta}</span>
      </div>

      <div className="relative flex flex-col gap-1.5">
        {card.big && (
          <div className="text-[64px] leading-none font-extrabold tracking-[-0.04em] md:text-[96px]">
            {card.big}
          </div>
        )}
        {card.head && (
          <div className="max-w-[640px] text-[26px] leading-[1.15] font-bold tracking-[-0.02em] md:text-[36px]">
            {card.head}
          </div>
        )}
        {card.unit && (
          <div className="max-w-[640px] text-[18px] leading-[1.3] font-bold md:text-[22px]">
            {card.unit}
          </div>
        )}
        {card.who && (
          <div className={cn("text-[15px] leading-normal font-medium", sub)}>{card.who}</div>
        )}
      </div>

      {card.duel && (
        <div className="relative grid grid-cols-2 gap-3">
          {card.duel.map((d) => (
            <div
              key={d.n}
              className="flex min-w-0 flex-col gap-1.5 rounded-[18px] bg-white p-3.5 md:p-5"
            >
              <span className="text-[14px] font-semibold text-muted-2">{d.n}</span>
              <span className="text-[44px] leading-none font-extrabold tracking-[-0.04em] text-ink md:text-[64px]">
                {d.s}
              </span>
              <span className="text-[13px] text-muted">{d.sub}</span>
            </div>
          ))}
        </div>
      )}

      {card.stats && (
        <div className="relative grid max-w-[520px] grid-cols-3 gap-2.5">
          {card.stats.map((t) => (
            <div key={t.l} className="rounded-[14px] bg-white/14 px-3 py-3.5">
              <div className="text-[24px] font-extrabold">{t.v}</div>
              <div className="mt-0.5 text-[13px] text-white/88">{t.l}</div>
            </div>
          ))}
        </div>
      )}

      {card.balls && (
        <div className="relative flex flex-col gap-2.5">
          {card.balls.map((o, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              {o.label && (
                <span className="w-16 text-[13px] font-semibold text-muted">{o.label}</span>
              )}
              {o.b.map((t, j) => (
                <BallDot key={j} t={t} />
              ))}
            </div>
          ))}
        </div>
      )}

      {card.bars && (
        <div className="relative flex max-w-[640px] flex-col gap-3">
          {card.bars.map((r) => (
            <div key={r.l} className="flex flex-col gap-1.5">
              <span className="flex justify-between gap-3 text-[14px]">
                <span className="font-semibold">{r.l}</span>
                <b className="font-extrabold">{r.v}</b>
              </span>
              <span className="h-2.5 overflow-hidden rounded-[5px] bg-border">
                <span
                  className="block h-full rounded-[5px] bg-brand"
                  style={{ width: `${r.p}%` }}
                />
              </span>
            </div>
          ))}
        </div>
      )}

      {card.list && (
        <div className="relative flex max-w-[640px] flex-col">
          {card.list.map((r) => (
            <div
              key={r.l}
              className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-border py-3 text-[15px]"
            >
              <span className="font-semibold">{r.l}</span>
              <span className="text-muted-2">{r.r}</span>
            </div>
          ))}
        </div>
      )}

      {card.top && (
        <ol className="relative m-0 grid list-none gap-x-10 p-0 md:grid-flow-col md:grid-cols-2 md:grid-rows-5">
          {card.top.map((t) => (
            <li
              key={t.n}
              className="flex items-center gap-3 border-t border-border py-2 text-[15px] md:py-3 md:text-[16px]"
            >
              <span className="w-5 flex-none font-semibold text-muted">{t.r}</span>
              <span className="min-w-0 flex-1 truncate font-semibold">{t.n}</span>
              <b className="flex-none font-extrabold text-brand-dark">{t.v}</b>
            </li>
          ))}
        </ol>
      )}

      {card.race && (
        <div className="relative flex flex-col gap-2.5">
          {card.race.map((r) => (
            <div
              key={r.n}
              className="flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-2xl bg-white px-3.5 py-3"
            >
              <span className="flex-[1_1_150px] text-[16px] font-bold text-ink">{r.n}</span>
              <span className="flex flex-wrap gap-1.5">
                {r.t.map((t) => (
                  <span
                    key={t}
                    className="inline-flex h-[30px] items-center gap-1.5 rounded-full bg-brand-tint px-2.5 text-[12.5px] font-bold text-brand-dark"
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d={TROPHY} />
                    </svg>
                    {t}
                  </span>
                ))}
                {card.next && (
                  <span className="inline-flex h-[30px] items-center rounded-full border-[1.5px] border-dashed border-brand-dash px-3 text-[12.5px] font-bold text-brand-dark">
                    {card.next}
                  </span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {card.scale && (
        <div className="relative max-w-[640px] pb-[34px]">
          <div className="relative h-2.5 rounded-[5px] bg-border">
            <span
              className="absolute inset-y-0 left-0 rounded-[5px] bg-brand opacity-[0.18]"
              style={{ width: `${TOP_TH_SCORE}%` }}
            />
            <span className="absolute -top-1.5 left-1/2 -ml-px h-[22px] w-0.5 bg-muted-2" />
            <span
              className="absolute -top-1.5 -ml-px h-[22px] w-0.5 bg-brand"
              style={{ left: `${TOP_TH_SCORE}%` }}
            />
          </div>
          <span className="absolute top-5 left-0 text-[13px] text-muted">0</span>
          <span className="absolute top-5 left-1/2 -translate-x-1/2 text-[13px] font-semibold whitespace-nowrap text-muted-2">
            50 · average player
          </span>
          <span className="absolute top-5 right-0 text-[13px] font-bold whitespace-nowrap text-brand-dark">
            {TOP_TH_SCORE} · top
          </span>
        </div>
      )}

      {card.points && (
        <ul className="relative m-0 flex max-w-[640px] list-none flex-col gap-2 p-0">
          {card.points.map((p) => (
            <li key={p} className="flex gap-2.5 text-[15px] leading-normal">
              <span
                className="mt-[9px] size-1.5 flex-none rounded-full bg-brand"
                aria-hidden="true"
              />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      )}

      <span className="flex-1" aria-hidden="true" />
      {card.foot && (
        <p className={cn("relative m-0 text-[14px] leading-normal", sub)}>{card.foot}</p>
      )}
    </article>
  );
}
