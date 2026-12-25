"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EventInput } from "@/lib/match-events";
import type { PadEvent } from "@/lib/queries/scorer";
import {
  nextUndo,
  reduce,
  ScoringError,
  type MatchEvent,
  type MatchInfo,
  type Projection,
} from "@/lib/scoring/reduce";

const toEvent = (e: PadEvent): MatchEvent => ({ ...e, at: new Date(e.at) }) as MatchEvent;

/** Turns a POST body into the stored event the reducer reads (UNDO names the seq it undoes). */
function stored(info: MatchInfo, events: MatchEvent[], input: EventInput): MatchEvent | null {
  const base = { seq: (events.at(-1)?.seq ?? 0) + 1, at: new Date() };
  if (input.type === "UNDO") {
    const undoesSeq = nextUndo(info, events);
    return undoesSeq === null ? null : { ...base, type: "UNDO", undoesSeq };
  }
  if (input.type === "START")
    return {
      ...base,
      type: "START",
      mode: input.mode,
      first: input.first,
      ...(input.toss ? { toss: input.toss } : {}),
    };
  if (input.type === "MODE_CHANGE") return { ...base, type: "MODE_CHANGE", mode: input.mode };
  return { ...base, ...input } as MatchEvent;
}

/**
 * The pad's events, applied at once with the same reducer the server runs (optimistic), and
 * posted one at a time in order. A 409 or a failed request drops what wasn't saved, shows the
 * server's message and refetches; the page remounts the pad on the server's latest state.
 */
export function useMatchEvents(matchId: string, info: MatchInfo, initial: PadEvent[]) {
  const router = useRouter();
  const [events, setEvents] = useState<MatchEvent[]>(() => initial.map(toEvent));
  const [error, setError] = useState<string | null>(null);
  const saved = useRef<MatchEvent[]>(events);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const generation = useRef(0);
  const local = useRef(events);

  // After a refetch the server's events replace ours (the message above stays on screen).
  useEffect(() => {
    const fresh = initial.map(toEvent);
    if (JSON.stringify(fresh) === JSON.stringify(local.current)) return;
    generation.current++;
    saved.current = fresh;
    local.current = fresh;
    setEvents(fresh);
  }, [initial]);

  const projection: Projection = useMemo(() => reduce(info, events), [info, events]);

  const send = useCallback(
    (input: EventInput): boolean => {
      const ev = stored(info, local.current, input);
      if (!ev) return false;
      const next = [...local.current, ev];
      let after: Projection;
      try {
        after = reduce(info, next);
      } catch (e) {
        if (e instanceof ScoringError) return false;
        throw e;
      }
      local.current = next;
      setEvents(next);
      setError(null);
      const gen = generation.current;
      queue.current = queue.current.then(async () => {
        if (gen !== generation.current) return;
        let message: string | null = null;
        try {
          const res = await fetch(`/api/matches/${matchId}/events`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(input),
          });
          const body = (await res.json().catch(() => null)) as
            (Projection & { error?: string }) | null;
          if (!res.ok)
            message = body?.error ?? "Couldn't save. Check the connection and try again.";
          else if (
            body &&
            (body.status !== after.status ||
              JSON.stringify(body.score) !== JSON.stringify(after.score))
          )
            message = "The score changed on another device. Showing the latest.";
        } catch {
          message = "Couldn't save. Check the connection and try again.";
        }
        if (gen !== generation.current) return;
        if (message === null) {
          saved.current = [...saved.current, ev];
          return;
        }
        // Drop everything not saved yet and show the server's state.
        generation.current++;
        local.current = saved.current;
        setEvents(saved.current);
        setError(message);
        router.refresh();
      });
      return true;
    },
    [info, matchId, router],
  );

  const canUndo = useMemo(() => nextUndo(info, events) !== null, [info, events]);

  return { events, projection, send, error, canUndo };
}
