"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CricketCard } from "@/components/site/cricket-card";
import { cn } from "@/lib/cn";
import {
  markSeen,
  slideOrder,
  withYear,
  type CardMemory,
  type CricketCard as Card,
} from "@/lib/cricket/cards";

// The hype cards as a slider (requirements §13, 17 Dec): a new card every 10 seconds, < and >
// with a "3 / 20" count and a pause button, swipe on phones. It opens on the viewer's own score
// card on a first visit, later on a card they haven't seen. It stops while hovered, touched or
// focused from the keyboard and while the tab is hidden, and doesn't move by itself with reduced
// motion. Since 24 Dec the box is as tall as the card on show, not the tallest card, and the
// controls sit above it so they stay put as it changes. With one card there's nothing to move
// to: no controls, and it never turns by itself.

const KEY = "cricket-cards";
const INTERVAL = 10_000;
const FADE = 150;

function readMemory(): CardMemory | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (value && typeof value === "object" && Array.isArray((value as CardMemory).seen)) {
      return { seen: (value as CardMemory).seen.filter((id) => typeof id === "string") };
    }
  } catch {
    // Storage blocked or broken: treat it as a first visit.
  }
  return null;
}

function saveMemory(memory: CardMemory) {
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    // Nothing to do: the next visit starts over.
  }
}

function Control({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="group flex size-11 flex-none cursor-pointer items-center justify-center rounded-full outline-none"
    >
      <span className="flex size-9 items-center justify-center rounded-full border border-border-strong bg-white text-[15px] font-semibold text-ink group-hover:bg-surface group-focus-visible:ring-2 group-focus-visible:ring-brand">
        {children}
      </span>
    </button>
  );
}

/**
 * `year` is the current year in the app time zone, from the server, so the cards say "this year".
 * `deck` is the installation's own cards (src/lib/cricket/content.ts); the viewer's card comes first.
 */
export function CricketCardSlider({
  mine,
  deck,
  year,
}: {
  mine: Card;
  deck: readonly Card[];
  year: number;
}) {
  const all = useMemo(() => [mine, ...deck].map((c) => withYear(c, year)), [mine, deck, year]);
  // Until the browser has picked the order, only the first card renders, hidden, so the box
  // already has that card's height (the viewer's own card, which a first visit opens on).
  const [cards, setCards] = useState<Card[] | null>(null);
  const [index, setIndex] = useState(0);
  // The viewer's own pause or play; until they press it, reduced motion decides.
  const [paused, setPaused] = useState<boolean | null>(null);
  const [hover, setHover] = useState(false);
  const [touch, setTouch] = useState(false);
  const [focus, setFocus] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [fading, setFading] = useState(false);
  // Bumped by a move the viewer makes, so the next card waits a full 10 seconds again.
  const [nudge, setNudge] = useState(0);
  const memory = useRef<CardMemory>({ seen: [] });
  const track = useRef<HTMLDivElement>(null);
  const picked = useRef(false);
  // The card a scroll we started is heading to; the scroll events on the way don't count.
  const heading = useRef<number | null>(null);

  useEffect(() => {
    // One order per visit, even when React runs the effect twice (Strict Mode in development).
    if (picked.current) return;
    picked.current = true;
    const stars = Object.fromEntries(all.map((c) => [c.id, c.star]));
    const { order, memory: m } = slideOrder(
      all.map((c) => c.id),
      stars,
      readMemory(),
      Math.random,
      mine.id,
    );
    memory.current = m;
    saveMemory(m);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(motion.matches);
    // The order needs the browser's memory, so it can only be set after the page has loaded.
    setCards(order.map((id) => all.find((c) => c.id === id) ?? all[0]!));
  }, [all, mine.id]);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => setReduced(motion.matches);
    const onVisibility = () => setHidden(document.hidden);
    motion.addEventListener("change", onMotion);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      motion.removeEventListener("change", onMotion);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const count = cards?.length ?? all.length;
  const several = count > 1;
  const stopped = paused ?? reduced;

  /** Where slide `i` starts in the track. */
  const offset = useCallback((i: number) => {
    const el = track.current?.children[i] as HTMLElement | undefined;
    return el ? el.offsetLeft : 0;
  }, []);

  const goTo = useCallback(
    (to: number, from: number) => {
      const el = track.current;
      if (!el) return;
      const i = (to + count) % count;
      // Going round from the last card to the first (or back) fades instead of scrolling
      // past every card in between.
      const wraps = Math.abs(i - from) > 1;
      setIndex(i);
      heading.current = Math.abs(el.scrollLeft - offset(i)) > 2 ? i : null;
      if (wraps && !reduced) {
        setFading(true);
        window.setTimeout(() => {
          el.scrollTo({ left: offset(i), behavior: "instant" });
          setFading(false);
        }, FADE);
      } else {
        el.scrollTo({ left: offset(i), behavior: reduced || wraps ? "instant" : "smooth" });
      }
    },
    [count, offset, reduced],
  );

  const move = (step: number) => {
    goTo(index + step, index);
    setNudge((n) => n + 1);
  };

  // A swipe (or any scroll) picks the card nearest the left edge.
  const onScroll = () => {
    const el = track.current;
    if (!el || fading) return;
    if (heading.current !== null) {
      if (Math.abs(el.scrollLeft - offset(heading.current)) > 2) return;
      heading.current = null;
    }
    let nearest = 0;
    for (let i = 1; i < el.children.length; i++) {
      if (Math.abs(offset(i) - el.scrollLeft) < Math.abs(offset(nearest) - el.scrollLeft)) {
        nearest = i;
      }
    }
    if (nearest !== index) {
      setIndex(nearest);
      setNudge((n) => n + 1);
    }
  };

  const playing = !!cards && several && !stopped && !hover && !touch && !focus && !hidden;

  // The box's height: the card on show. Measured again whenever that card's size changes
  // (a narrower window, a font loading).
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const slide = track.current?.children[index] as HTMLElement | undefined;
    if (!slide) return;
    const measure = () => setHeight(slide.offsetHeight);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(slide);
    return () => watch.disconnect();
  }, [index, cards]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => goTo(index + 1, index), INTERVAL);
    return () => window.clearTimeout(timer);
  }, [playing, index, nudge, goTo]);

  useEffect(() => {
    const card = cards?.[index];
    if (!card) return;
    memory.current = markSeen(memory.current, card.id);
    saveMemory(memory.current);
  }, [cards, index]);

  const shown = cards ?? all.slice(0, 1);
  return (
    <div
      className="flex flex-col gap-1.5 md:gap-2"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setHover(false)}
      onFocus={(e) => setFocus(e.target.matches(":focus-visible"))}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocus(false);
      }}
    >
      {several && (
        <div data-controls="" className="flex items-center justify-between gap-3">
          <p className="m-0 text-[13px] leading-[1.4] text-muted">
            {stopped ? "Paused. Use the arrows to see more." : "A new card every 10 seconds."}
          </p>
          <div className="-mr-1 flex flex-none items-center">
            <Control label="Previous card" onClick={() => move(-1)}>
              &lt;
            </Control>
            <span className="min-w-[52px] text-center text-[13px] font-semibold text-muted-2 tabular-nums">
              {index + 1} / {count}
            </span>
            <Control label="Next card" onClick={() => move(1)}>
              &gt;
            </Control>
            <Control
              label={stopped ? "Play cards" : "Pause cards"}
              onClick={() => {
                setPaused(!stopped);
                setNudge((n) => n + 1);
              }}
            >
              {stopped ? (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M7 4.5v15l13-7.5z" />
                </svg>
              ) : (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
                </svg>
              )}
            </Control>
          </div>
        </div>
      )}
      <div
        data-cards-box=""
        className={cn(
          "relative overflow-hidden",
          cards && !reduced && "transition-[height] duration-200",
        )}
        style={height === null ? undefined : { height }}
      >
        {!cards && (
          <div
            aria-busy="true"
            aria-label="Loading cricket cards"
            className="absolute inset-0 rounded-[24px] bg-surface md:rounded-[28px]"
          />
        )}
        <div
          ref={track}
          onScroll={onScroll}
          onTouchStart={() => {
            heading.current = null;
            setTouch(true);
          }}
          onWheel={() => {
            heading.current = null;
          }}
          onTouchEnd={() => setTouch(false)}
          onTouchCancel={() => setTouch(false)}
          aria-live={playing ? "off" : "polite"}
          className={cn(
            "relative flex items-start snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            "transition-opacity duration-150",
            !cards && "invisible",
            fading && "opacity-0",
          )}
        >
          {shown.map((card, i) => (
            <div
              key={card.id}
              role="group"
              aria-roledescription="slide"
              aria-label={several ? `${i + 1} of ${count}` : undefined}
              aria-hidden={i !== index}
              className="grid w-full flex-none snap-start"
            >
              <CricketCard card={card} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
