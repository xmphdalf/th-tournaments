"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import type { BracketCard as Card, BracketColumn } from "@/lib/queries/site";

const ROW_TONE = {
  win: "font-bold text-ink",
  plain: "font-medium text-ink",
  lose: "font-medium text-muted",
  tbd: "font-medium text-muted",
} as const;

/**
 * Desktop card height: two 44px rows, a note strip with room for two lines, borders. Every card
 * is this tall, so the lines always meet its middle.
 */
const CARD_H = 134;
/** Room for one card in a column. */
const PITCH = CARD_H + 20;
/** The gap between columns, where the lines run. */
const GAP = 48;

export function BracketCard({ card, fixed = false }: { card: Card; fixed?: boolean }) {
  return (
    <Link
      href={`/matches/${card.id}`}
      className={cn(
        "block overflow-hidden rounded-[14px] bg-white text-ink no-underline hover:text-ink",
        card.live ? "border-[1.5px] border-live-border" : "border border-border",
        fixed && "flex h-full flex-col",
      )}
    >
      {card.rows.map((r, i) => (
        <span
          key={i}
          className={cn(
            "flex h-11 flex-none items-center gap-2.5 px-3.5",
            i > 0 && "border-t border-divider",
          )}
        >
          <span className={cn("flex-1 truncate text-[15px]", ROW_TONE[r.tone])}>{r.name}</span>
          <span className={cn("text-[15px] tabular-nums", ROW_TONE[r.tone])}>{r.score}</span>
        </span>
      ))}
      {card.note && (
        <span
          className={cn(
            "flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-semibold",
            fixed && "min-h-0 flex-1 py-1.5 leading-[1.25]",
            card.live ? "bg-live-soft text-live-dark" : "bg-surface text-muted",
          )}
        >
          {card.live && (
            <span aria-hidden="true" className="size-[7px] flex-none rounded-full bg-live" />
          )}
          <span className={fixed ? "line-clamp-2" : undefined}>{card.note}</span>
        </span>
      )}
    </Link>
  );
}

const key = (round: number, slot: number) => `${round}:${slot}`;

/**
 * Where each card sits, top to bottom. A card in a later round sits halfway between the
 * matches that feed it; one fed by a single match (the other side had a bye) sits level with
 * it. First matches, and later ones with no feeder on the page, take the next free place.
 */
function placeCards(columns: BracketColumn[]) {
  const byKey = new Map<string, Card>();
  for (const c of columns) for (const card of c.cards) byKey.set(key(card.round, card.slot), card);
  const feeders = (card: Card) =>
    [key(card.round - 1, card.slot * 2 - 1), key(card.round - 1, card.slot * 2)]
      .map((k) => byKey.get(k))
      .filter((c): c is Card => !!c);
  const y = new Map<string, number>();
  let next = 0;
  const place = (card: Card): number => {
    const from = feeders(card).map(place);
    const at = from.length ? from.reduce((a, b) => a + b, 0) / from.length : next++ * PITCH;
    y.set(card.id, at);
    return at;
  };
  const last = columns.at(-1)?.cards ?? [];
  for (const card of last) place(card);
  // Anything not reached from the last round (a partial draw) still gets a place.
  for (const c of columns) for (const card of c.cards) if (!y.has(card.id)) place(card);
  const height = Math.max(...y.values(), 0) + CARD_H;
  return { y, feeders, height };
}

/** Desktop: every round side by side (Game-TT), joined by lines (10 Dec). */
export function BracketColumns({ columns }: { columns: BracketColumn[] }) {
  const { y, feeders, height } = placeCards(columns);
  // Results that arrive while the page is open draw their line in; the rest are just there.
  const wonNow = columns.flatMap((c) => c.cards.filter((x) => x.won).map((x) => x.id)).join(" ");
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const now = new Set(wonNow ? wonNow.split(" ") : []);
    const before = seen.current;
    seen.current = now;
    if (!before) return;
    const added = [...now].filter((id) => !before.has(id));
    if (!added.length) return;
    setFresh(new Set(added));
    const t = setTimeout(() => setFresh(new Set()), 900);
    return () => clearTimeout(t);
  }, [wonNow]);

  const mid = (card: Card) => (y.get(card.id) ?? 0) + CARD_H / 2;
  const half = GAP / 2;
  return (
    <section aria-label="Bracket" className="hidden overflow-x-auto md:block">
      <div
        className="grid gap-y-3"
        style={{
          gridTemplateColumns: columns.map(() => "minmax(220px, 1fr)").join(` ${GAP}px `),
          minWidth: columns.length * 220 + (columns.length - 1) * GAP,
        }}
      >
        {columns.map((col, i) => (
          <Fragment key={col.round}>
            <div className="text-[13px] font-semibold text-muted" style={{ gridRow: 1 }}>
              {col.title}
            </div>
            {i < columns.length - 1 && <span style={{ gridRow: 1 }} />}
          </Fragment>
        ))}
        {columns.map((col, i) => {
          const nextCol = columns[i + 1];
          const paths = (nextCol?.cards ?? []).flatMap((parent) =>
            feeders(parent).map((child) => {
              const a = mid(child);
              const b = mid(parent);
              return {
                child,
                // To the join, then on into the next match.
                d: `M0 ${a}H${half}V${b}H${GAP}`,
                toJoin: `M0 ${a}H${half}V${b}`,
                len: half + Math.abs(b - a) + half,
              };
            }),
          );
          return (
            <Fragment key={col.round}>
              <div className="relative" style={{ gridRow: 2, height }}>
                {col.cards.map((card) => (
                  <div
                    key={card.id}
                    className="absolute inset-x-0"
                    style={{ top: y.get(card.id), height: CARD_H }}
                  >
                    <BracketCard card={card} fixed />
                  </div>
                ))}
              </div>
              {nextCol && (
                <svg
                  aria-hidden="true"
                  width={GAP}
                  height={height}
                  className="overflow-visible"
                  style={{ gridRow: 2 }}
                >
                  {paths.map((p) => (
                    <path
                      key={`g${p.child.id}`}
                      d={p.d}
                      fill="none"
                      className="stroke-border-strong"
                      strokeWidth={1}
                    />
                  ))}
                  {paths
                    .filter((p) => p.child.won)
                    .map((p) => (
                      <path
                        key={`w${p.child.id}`}
                        d={p.d}
                        fill="none"
                        className={cn("stroke-ink", fresh.has(p.child.id) && "bracket-draw")}
                        style={{ ["--len" as string]: `${Math.ceil(p.len)}px` }}
                        strokeWidth={2}
                      />
                    ))}
                  {paths
                    .filter((p) => p.child.live)
                    .map((p) => (
                      <path
                        key={`l${p.child.id}`}
                        d={p.toJoin}
                        fill="none"
                        className="bracket-live stroke-live-border"
                        strokeWidth={1.5}
                      />
                    ))}
                </svg>
              )}
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}
