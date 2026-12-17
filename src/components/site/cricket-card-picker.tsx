"use client";

import { useEffect, useRef, useState } from "react";
import { CricketCard } from "@/components/site/cricket-card";
import {
  DECK,
  pickCard,
  withYear,
  type CardMemory,
  type CricketCard as Card,
} from "@/lib/cricket/cards";

// A new card on each visit (requirements §13, 17 Dec): the first visit shows the viewer's own
// TH Score card, then every card once before any comes back. The browser remembers what it showed.

const KEY = "th-cricket-cards";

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

/** `year` is the current year in IST, from the server, so the cards say "this year". */
export function CricketCardPicker({ mine, year }: { mine: Card; year: number }) {
  const [card, setCard] = useState<Card | null>(null);
  // One pick per visit, even when React runs the effect twice (Strict Mode in development).
  const picked = useRef(false);

  useEffect(() => {
    if (picked.current) return;
    picked.current = true;
    const deck = [mine, ...DECK].map((c) => withYear(c, year));
    const stars = Object.fromEntries(deck.map((c) => [c.id, c.star]));
    const { id, memory } = pickCard(
      deck.map((c) => c.id),
      stars,
      readMemory(),
      Math.random,
      mine.id,
    );
    try {
      localStorage.setItem(KEY, JSON.stringify(memory));
    } catch {
      // Nothing to do: the next visit starts over.
    }
    // The pick needs the browser's memory, so it can only happen after the page has loaded.
    setCard(deck.find((c) => c.id === id) ?? mine);
  }, [mine, year]);

  if (!card) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading a cricket card"
        className="h-[380px] rounded-[24px] bg-surface md:h-[400px] md:rounded-[28px]"
      />
    );
  }
  return <CricketCard card={card} />;
}
