/**
 * Database reads for the admin screens. Pages call these after the layout's admin guard.
 */
import type { EntryType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { computeStandings } from "@/lib/standings";
import { formatCalendarDate, formatTime, localDayKey } from "@/lib/format";
import { gameName, PLAYABLE_SPORTS, SPORT_ENTRY_TYPES, SPORT_NAME } from "@/lib/games";
import { eventOf } from "@/lib/import/plan";
import { mutualPairs, type EventKey } from "@/lib/import/registrations";
import { openTournament } from "@/lib/tournament-rules";
import {
  entryCount,
  entryName,
  firstName,
  FORMAT_TEXT,
  gameProgress,
  isFinished,
  roundName,
  type Progress,
  listLabels,
} from "./names";

const person = { select: { name: true } } as const;
const entrySelect = { select: { id: true, members: { select: { person } } } } as const;
const entryWithIds = {
  select: { id: true, members: { select: { personId: true, person } } },
} as const;

/** The tournament the admin works on: the one that isn't over yet, else the latest. */
export async function currentTournament() {
  return (await openTournament()) ?? db.tournament.findFirst({ orderBy: { startsOn: "desc" } });
}

export type PairUp = {
  pairs: { a: { id: string; name: string }; b: { id: string; name: string } }[];
  single: { id: string; name: string }[];
  signedUp: number;
};

/**
 * Pairs from the registrations, by the import's own rule (each names the other, by name or
 * email, ignoring case and spaces), so set-up shows the pairs the import preview promised.
 */
export function pairUp(
  regs: {
    personId: string;
    name: string;
    email: string;
    aliases: string[];
    partnerText: string | null;
  }[],
): PairUp {
  const people = regs.map((r) => ({ ...r, id: r.personId, partner: r.partnerText }));
  const used = new Set<string>();
  const pairs: PairUp["pairs"] = mutualPairs(people).map(([a, b]) => {
    used.add(a.id).add(b.id);
    return { a: { id: a.id, name: a.name }, b: { id: b.id, name: b.name } };
  });
  const single = regs
    .filter((r) => !used.has(r.personId))
    .map((r) => ({ id: r.personId, name: r.name }));
  return { pairs, single, signedUp: regs.length };
}

export async function registrationsFor(gameId: string) {
  const rows = await db.registrationGame.findMany({
    where: { gameId },
    select: {
      partnerText: true,
      registration: {
        select: {
          submittedAt: true,
          person: { select: { id: true, name: true, email: true, emailAliases: true } },
        },
      },
    },
    orderBy: { registration: { submittedAt: "asc" } },
  });
  return rows.map((r) => ({
    personId: r.registration.person.id,
    name: r.registration.person.name,
    email: r.registration.person.email.toLowerCase(),
    aliases: r.registration.person.emailAliases.map((e) => e.toLowerCase()),
    partnerText: r.partnerText,
  }));
}

/**
 * Who ticked each event on the form, from the saved answers, so a sport can show its numbers
 * before its games exist (#53). Pairs follow the import's rule.
 */
export async function signupsByEvent(
  tournamentId: string,
): Promise<Partial<Record<EventKey, { signedUp: number; pairs: number }>>> {
  const regs = await db.registration.findMany({
    where: { tournamentId },
    select: {
      events: true,
      person: { select: { id: true, name: true, email: true, emailAliases: true } },
    },
  });
  const byEvent = new Map<EventKey, Parameters<typeof pairUp>[0]>();
  for (const r of regs) {
    for (const e of (r.events ?? []) as { event: EventKey; partnerText: string | null }[]) {
      const list = byEvent.get(e.event) ?? [];
      list.push({
        personId: r.person.id,
        name: r.person.name,
        email: r.person.email.toLowerCase(),
        aliases: r.person.emailAliases.map((x) => x.toLowerCase()),
        partnerText: e.partnerText,
      });
      byEvent.set(e.event, list);
    }
  }
  return Object.fromEntries(
    [...byEvent].map(([e, list]) => [
      e,
      { signedUp: list.length, pairs: pairUp(list).pairs.length },
    ]),
  );
}

/** "5 pairs" or "13 players" from registrations, for a game without entries yet. */
function registeredCount(entryType: EntryType, regs: Awaited<ReturnType<typeof registrationsFor>>) {
  if (entryType === "DOUBLES") return pairUp(regs).pairs.length;
  return regs.length;
}

export type GameRow = {
  id: string;
  sport: string;
  name: string;
  status: "COMING_SOON" | "NOT_SET_UP" | "RUNNING" | "ENDED";
  format: string;
  players: string;
  playersPhone: string;
  progress: string;
  progressPhone: string;
  pct: number;
  scorers: string;
  cta: { label: string; href: string } | null;
  phoneHref: string;
};

export type Attention =
  | { kind: "noShow"; matchId: string; title: string; detail: string; detailPhone: string }
  | { kind: "noScorer"; href: string; title: string; detail: string }
  | {
      kind: "setUp";
      sport: string;
      href: string;
      title: string;
      titlePhone: string;
      detail: string;
    }
  | { kind: "unplaced"; href: string; title: string; detail: string }
  | { kind: "tied"; href: string; title: string; detail: string };

/** Everything on the admin tournament page (Admin-Games). */
export async function tournamentOverview(tournamentId: string) {
  const tournament = await db.tournament.findUniqueOrThrow({
    where: { id: tournamentId },
    select: { sports: true },
  });
  const games = await db.game.findMany({
    where: { tournamentId },
    include: {
      entries: { where: { replacesId: null }, select: { id: true } },
      matches: {
        orderBy: [{ stage: "asc" }, { round: "asc" }, { slot: "asc" }],
        select: {
          id: true,
          stage: true,
          round: true,
          label: true,
          status: true,
          noShowAt: true,
          scheduledAt: true,
          added: true,
          counts: true,
          scorer: { select: { id: true, name: true } },
          entryA: entryWithIds,
          entryB: entryWithIds,
          events: {
            where: { type: "NO_SHOW" },
            orderBy: { seq: "desc" },
            take: 1,
            select: { payload: true, by: person },
          },
        },
      },
      _count: { select: { registrations: true } },
    },
  });
  // The mocks list Table Tennis, Carrom, Foosball, Pickleball, then cricket; singles first.
  const ORDER = ["TABLE_TENNIS", "CARROM", "FOOSBALL", "PICKLEBALL", "CRICKET"];
  const TYPE = ["SINGLES", "DOUBLES", "TEAM"];
  games.sort(
    (a, b) =>
      ORDER.indexOf(a.sport) - ORDER.indexOf(b.sport) ||
      TYPE.indexOf(a.entryType) - TYPE.indexOf(b.entryType),
  );

  const rows: GameRow[] = [];
  const attention: Attention[] = [];
  const noScorer: { game: string; gameId: string; rounds: Set<string> }[] = [];
  let noScorerCount = 0;

  for (const g of games) {
    const name = g.sport === "CRICKET" ? "Box cricket" : gameName(g.sport, g.entryType);
    const href = `/admin/games/${g.id}`;
    if (g.status === "COMING_SOON") {
      rows.push({
        id: g.id,
        sport: g.sport,
        name,
        status: g.status,
        format: "Coming soon",
        players: `${g._count.registrations} interested`,
        playersPhone: `${g._count.registrations} interested`,
        progress: "Not started",
        progressPhone: "Coming soon",
        pct: 0,
        scorers: "—",
        cta: null,
        phoneHref: "/cricket",
      });
      continue;
    }
    if (g.status === "NOT_SET_UP") {
      const regs = await registrationsFor(g.id);
      const n = registeredCount(g.entryType, regs);
      const starts = g.startsOn ? `Starts ${formatCalendarDate(g.startsOn)}` : "Not started";
      rows.push({
        id: g.id,
        sport: g.sport,
        name,
        status: g.status,
        format: "Not set up",
        players: entryCount(n, g.entryType, true),
        playersPhone: entryCount(n, g.entryType),
        progress: starts,
        progressPhone: g.startsOn
          ? `Not set up · starts ${formatCalendarDate(g.startsOn)}`
          : "Not set up",
        pct: 0,
        scorers: "—",
        cta: { label: "Set up", href: `${href}/setup` },
        phoneHref: `${href}/setup`,
      });
      const registered = `${entryCount(n, g.entryType)} registered`;
      attention.push({
        kind: "setUp",
        sport: g.sport,
        href: `${href}/setup`,
        title: `${name} isn't set up yet`,
        titlePhone: `${name} isn't set up`,
        detail: g.startsOn
          ? `${registered} · starts ${formatCalendarDate(g.startsOn)}`
          : registered,
      });
      continue;
    }

    const progress: Progress = gameProgress(g.format, g.matches);
    const scorers = [
      ...new Set(g.matches.flatMap((m) => (m.scorer ? [firstName(m.scorer.name)] : []))),
    ];
    rows.push({
      id: g.id,
      sport: g.sport,
      name,
      status: g.status,
      format: g.format ? FORMAT_TEXT[g.format] : "—",
      players: entryCount(g.entries.length, g.entryType, true),
      playersPhone: entryCount(g.entries.length, g.entryType),
      progress: g.status === "ENDED" ? "Ended" : progress.text,
      progressPhone: g.status === "ENDED" ? "Ended" : progress.text,
      pct: progress.pct,
      scorers: scorers.length ? scorers.join(", ") : "—",
      cta: { label: "Manage", href },
      phoneHref: href,
    });

    // A group finished level on everything: a play-off settles it (§13, countback).
    const groupStage = g.matches.filter((m) => m.stage === "GROUP" && m.counts);
    if (groupStage.length && groupStage.every((m) => isFinished(m.status))) {
      for (const tie of await levelTies(g.id)) {
        const who = listLabels(tie.names);
        // Two level: one play-off between them. More: the admin adds play-offs between them,
        // and the countback reads those like any match among the tied (§6).
        attention.push({
          kind: "tied",
          href:
            tie.ids.length === 2
              ? `/admin/games/${g.id}/add?a=${tie.ids[0]}&b=${tie.ids[1]}`
              : `/admin/games/${g.id}/add?playoff=1`,
          title: `${who} are level${tie.group ? ` in Group ${tie.group}` : ""}`,
          detail: `Level on every tie-break · ${name}`,
        });
      }
    }

    for (const m of g.matches) {
      // A scorer who has since come into the match as a player (a winner moving on, a
      // replacement) can't score it (requirements §3), so it needs another scorer.
      const plays = (e: typeof m.entryA) => e?.members.some((x) => x.personId === m.scorer?.id);
      if (m.scorer && !isFinished(m.status) && (plays(m.entryA) || plays(m.entryB))) {
        const who = firstName(m.scorer.name);
        attention.push({
          kind: "noScorer",
          href: `/admin/matches/${m.id}#scorer`,
          title: `${who} can't score ${
            m.stage === "KNOCKOUT" && m.label
              ? m.label
              : `${entryName(m.entryA)} vs ${entryName(m.entryB)}`
          }`,
          detail: `${who} is playing in it now · ${name}`,
        });
      }
      if (m.noShowAt) {
        const payload = (m.events[0]?.payload ?? {}) as { missing?: ("A" | "B")[] };
        const missing = (payload.missing ?? []).map((s) =>
          entryName(s === "A" ? m.entryA : m.entryB),
        );
        const who = missing.length ? missing.join(" and ") : "A player";
        const by = m.events[0]?.by ? firstName(m.events[0].by.name) : null;
        const label = m.label ?? "";
        attention.unshift({
          kind: "noShow",
          matchId: m.id,
          title: `${who} didn't turn up`,
          detail: `${name} ${label}${by ? ` · reported by ${by}, ${formatTime(m.noShowAt)}` : ""}`,
          detailPhone: `${name} ${label}`,
        });
      }
      // Only unfinished matches due today in the app time zone, so the card can match the mock's "2".
      if (
        !m.scorer &&
        !isFinished(m.status) &&
        m.scheduledAt &&
        localDayKey(m.scheduledAt) === localDayKey(new Date())
      ) {
        noScorerCount++;
        let entry = noScorer.find((x) => x.gameId === g.id);
        if (!entry) noScorer.push((entry = { game: name, gameId: g.id, rounds: new Set() }));
        const lastRound = Math.max(
          ...g.matches.filter((x) => x.stage === "KNOCKOUT").map((x) => x.round),
        );
        entry.rounds.add(
          m.stage === "GROUP"
            ? "group matches"
            : roundName(2 ** (lastRound - m.round)).toLowerCase(),
        );
      }
    }
  }

  // Signed up after the game was set up: not in the draw yet (requirements §5.7).
  for (const g of games) {
    if (g.status !== "RUNNING") continue;
    const names = await unplacedFor(g.id);
    if (!names.length) continue;
    const game = gameName(g.sport, g.entryType);
    attention.push({
      kind: "unplaced",
      href: `/admin/games/${g.id}#unplaced`,
      title: `${names.length === 1 ? "1 new player isn't" : `${names.length} new players aren't`} in ${game}`,
      detail: `${names.map(firstName).join(", ")} signed up after the fixtures were made`,
    });
  }

  if (noScorerCount) {
    const first = noScorer[0]!;
    const detail =
      noScorer.length === 1
        ? first.rounds.size === 1
          ? `${first.game} ${[...first.rounds][0]}`
          : first.game
        : noScorer.length === 2
          ? `${noScorer[0]!.game} and ${noScorer[1]!.game}`
          : `${noScorer[0]!.game}, ${noScorer[1]!.game} and ${noScorer.length - 2} more`;
    const card: Attention = {
      kind: "noScorer",
      href: `/admin/games/${first.gameId}`,
      title: `${noScorerCount} ${noScorerCount === 1 ? "match has" : "matches have"} no scorer`,
      detail,
    };
    const at = attention.findIndex((a) => a.kind === "setUp");
    attention.splice(at < 0 ? attention.length : at, 0, card);
  }

  // Sports ticked on the tournament whose games aren't chosen yet: singles, doubles or both
  // is picked in the sport's own set-up, and the other kind can be added later (#53).
  const sports = PLAYABLE_SPORTS.filter(
    (sp) => tournament.sports.includes(sp) || games.some((g) => g.sport === sp),
  );
  const signups = sports.some((sp) => !games.some((g) => g.sport === sp))
    ? await signupsByEvent(tournamentId)
    : {};
  const add: { label: string; href: string }[] = [];
  for (const sp of sports) {
    const sportHref = `/admin/tournaments/${tournamentId}/sports/${sp}`;
    const have = games.filter((g) => g.sport === sp);
    if (have.length) {
      for (const kind of SPORT_ENTRY_TYPES[sp]) {
        if (have.some((g) => g.entryType === kind)) continue;
        add.push({ label: `Add ${gameName(sp, kind)}`, href: `${sportHref}?add=${kind}` });
      }
      continue;
    }
    const counts = SPORT_ENTRY_TYPES[sp].map((kind) => {
      const n = signups[eventOf(sp, kind)!];
      if (kind === "DOUBLES") return entryCount(n?.pairs ?? 0, "DOUBLES");
      return entryCount(n?.signedUp ?? 0, "SINGLES");
    });
    const players = counts.join(" · ");
    rows.push({
      id: `sport-${sp}`,
      sport: sp,
      name: SPORT_NAME[sp],
      status: "NOT_SET_UP",
      format: "Not set up",
      players,
      playersPhone: players,
      progress: "Not started",
      progressPhone: "Not set up",
      pct: 0,
      scorers: "—",
      cta: { label: "Set up", href: sportHref },
      phoneHref: sportHref,
    });
    attention.push({
      kind: "setUp",
      sport: sp,
      href: sportHref,
      title: `${SPORT_NAME[sp]} isn't set up yet`,
      titlePhone: `${SPORT_NAME[sp]} isn't set up`,
      detail: `${players} registered`,
    });
  }
  // Set-up cards in the games' order, like the rows below them.
  const cards = attention.filter((a) => a.kind === "setUp");
  cards.sort((a, b) => ORDER.indexOf(a.sport) - ORDER.indexOf(b.sport));
  let c = 0;
  for (let i = 0; i < attention.length; i++) {
    if (attention[i]!.kind === "setUp") attention[i] = cards[c++]!;
  }
  const stable = new Map(rows.map((r, i) => [r.id, i]));
  rows.sort(
    (a, b) =>
      ORDER.indexOf(a.sport) - ORDER.indexOf(b.sport) || stable.get(a.id)! - stable.get(b.id)!,
  );

  return { rows, attention, add };
}

const matchSelect = {
  id: true,
  stage: true,
  round: true,
  slot: true,
  label: true,
  bestOf: true,
  status: true,
  seedA: true,
  seedB: true,
  nextMatchId: true,
  nextSide: true,
  scheduledAt: true,
  venue: true,
  startedAt: true,
  score: true,
  noShowAt: true,
  winnerEntryId: true,
  scorerId: true,
  added: true,
  counts: true,
  _count: { select: { feeders: true } },
  scorer: { select: { id: true, name: true } },
  entryA: {
    select: {
      id: true,
      group: true,
      withdrawnAt: true,
      members: { select: { personId: true, person } },
    },
  },
  entryB: {
    select: {
      id: true,
      group: true,
      withdrawnAt: true,
      members: { select: { personId: true, person } },
    },
  },
} as const;

/** A game with its matches, for Admin-Game and the sheets over it. */
/**
 * People who signed up after a game was set up and so aren't in its draw (requirements §5.7:
 * they appear as unplaced and the admin decides). People left out at set-up don't count.
 */
export async function unplacedFor(gameId: string): Promise<string[]> {
  const first = await db.match.findFirst({
    where: { gameId },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });
  if (!first) return [];
  const rows = await db.registrationGame.findMany({
    where: {
      gameId,
      registration: {
        createdAt: { gt: first.createdAt },
        person: { entries: { none: { entry: { gameId } } } },
      },
    },
    select: { registration: { select: { person: { select: { name: true } } } } },
    orderBy: { registration: { person: { name: "asc" } } },
  });
  return rows.map((r) => r.registration.person.name);
}

export async function gameDetail(gameId: string) {
  const unplaced = await unplacedFor(gameId);
  const game = await db.game.findUnique({
    where: { id: gameId },
    include: {
      tournament: true,
      entries: { where: { replacesId: null }, select: { id: true } },
      matches: {
        orderBy: [{ stage: "asc" }, { round: "asc" }, { slot: "asc" }],
        select: matchSelect,
      },
    },
  });
  return game && { ...game, unplaced };
}
export type GameDetail = NonNullable<Awaited<ReturnType<typeof gameDetail>>>;
export type DetailMatch = GameDetail["matches"][number];

/** Rows of a finished group stage still level after every tie-break: a play-off decides. */
async function levelTies(gameId: string) {
  const [entries, matches] = await Promise.all([
    db.entry.findMany({
      where: { gameId },
      select: {
        id: true,
        group: true,
        withdrawnAt: true,
        replacesId: true,
        members: { select: { person: { select: { name: true } } } },
      },
    }),
    db.match.findMany({
      where: { gameId, stage: "GROUP" },
      select: {
        stage: true,
        status: true,
        bestOf: true,
        entryAId: true,
        entryBId: true,
        winnerEntryId: true,
        score: true,
        counts: true,
        added: true,
      },
    }),
  ]);
  const rows = computeStandings(entries, matches);
  const names = new Map(entries.map((e) => [e.id, entryName(e)]));
  // Runs of rows the countback left level with the next one: each run is one tie.
  const ties: { group: string | null; ids: string[]; names: string[] }[] = [];
  let run: typeof rows = [];
  for (const r of rows) {
    if (!r.withdrawn) run.push(r);
    if (r.tieWithNext === "UNDECIDED" && !r.withdrawn) continue;
    if (run.length >= 2) {
      ties.push({
        group: run[0]!.group,
        ids: run.map((x) => x.entryId),
        names: run.map((x) => names.get(x.entryId) ?? "?"),
      });
    }
    run = [];
  }
  return ties;
}
