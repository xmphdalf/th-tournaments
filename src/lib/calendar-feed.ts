/**
 * The self-updating calendar (requirements §13, decided 9 Dec): each person has a private feed
 * of the matches they play or score. The key in its link is the only thing that opens it, as
 * calendar apps can't sign in; it holds names, times and places, never phone numbers.
 */
import { randomBytes } from "node:crypto";
import { entryName, sourceText } from "@/components/admin/names";
import { refreshNameContext } from "@/lib/name-context";
import { db } from "@/lib/db";
import { gameName } from "@/lib/games";
import { canSeeTournament, visibilitySelect } from "@/lib/visibility";
import { matchDetails, type CalendarEvent } from "./calendar";
import { appName } from "@/lib/config";

const newKey = () => randomBytes(24).toString("base64url");

/** Their feed key, made on first use. */
export async function feedKey(personId: string): Promise<string> {
  const p = await db.person.findUniqueOrThrow({
    where: { id: personId },
    select: { calendarToken: true },
  });
  if (p.calendarToken) return p.calendarToken;
  const key = newKey();
  await db.person.update({ where: { id: personId }, data: { calendarToken: key } });
  return key;
}

/** A new key: the old link stops working (if it was shared by mistake). */
export async function resetFeedKey(personId: string): Promise<string> {
  const key = newKey();
  await db.person.update({ where: { id: personId }, data: { calendarToken: key } });
  return key;
}

const named = {
  select: {
    id: true,
    name: true,
    members: { select: { personId: true, person: { select: { name: true } } } },
  },
};

/** The feed behind a key, or null for a key that doesn't exist (any more). */
export async function feedFor(key: string, origin: string, now = new Date()) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(key)) return null;
  await refreshNameContext(); // calendar apps call without signing in: "Sam N." here too
  const person = await db.person.findUnique({
    where: { calendarToken: key },
    select: { id: true, name: true, isAdmin: true },
  });
  if (!person) return null;
  // Their matches from a month back on: played or scored, with a time.
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const playing = {
    members: { some: { personId: person.id } },
    withdrawnAt: null,
    replacedBy: null,
  };
  const found = await db.match.findMany({
    where: {
      scheduledAt: { gte: since },
      OR: [{ scorerId: person.id }, { entryA: playing }, { entryB: playing }],
    },
    select: {
      id: true,
      stage: true,
      label: true,
      round: true,
      status: true,
      scheduledAt: true,
      venue: true,
      seedA: true,
      seedB: true,
      scorerId: true,
      entryA: named,
      entryB: named,
      feeders: { select: { label: true, nextSide: true, status: true, winnerEntryId: true } },
      game: {
        select: {
          sport: true,
          entryType: true,
          matchMinutes: true,
          tournament: { select: visibilitySelect },
        },
      },
    },
    orderBy: { scheduledAt: "asc" },
  });
  // While it's private, players don't get their matches yet; a scorer still gets theirs.
  const matches = found.filter(
    (m) => m.scorerId === person.id || canSeeTournament(person, m.game.tournament, now),
  );
  const events: CalendarEvent[] = matches.map((m) => {
    const side = (s: "A" | "B") => {
      const e = s === "A" ? m.entryA : m.entryB;
      if (e) return entryName(e);
      const f = m.feeders.find((x) => x.nextSide === s);
      const src = sourceText(s === "A" ? m.seedA : m.seedB, f) ?? "to be decided";
      return src[0]!.toUpperCase() + src.slice(1);
    };
    const plays = [m.entryA, m.entryB].some((e) =>
      e?.members.some((x) => x.personId === person.id),
    );
    const game = gameName(m.game.sport, m.game.entryType);
    const label = m.stage === "KNOCKOUT" ? m.label : null;
    // While it's private its match page is closed to its scorer, but the scoring page isn't.
    const page = canSeeTournament(person, m.game.tournament, now) ? "matches" : "scorer/matches";
    return {
      uid: `${m.id}@tournaments`,
      title: [
        !plays && m.scorerId === person.id ? "Scoring" : null,
        game,
        label,
        `${side("A")} vs ${side("B")}`,
      ]
        .filter(Boolean)
        .join(" · "),
      start: m.scheduledAt!,
      minutes: m.game.matchMinutes,
      location: m.venue,
      details: matchDetails(`${origin}/${page}/${m.id}`),
    };
  });
  return { name: `${appName()} · ${person.name.split(" ")[0]}`, events };
}
