/**
 * "Only one tournament runs at a time. Admins can create the next one once the current one has
 * ended." (requirements §2). One rule for the New tournament screen, its server action and the API.
 */
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { formatCalendarDate, localDayKey } from "@/lib/format";

type Reader = Pick<Prisma.TransactionClient, "tournament">;

/** Today in the app time zone as a `@db.Date` (UTC midnight). */
export function localToday(now = new Date()): Date {
  return new Date(`${localDayKey(now)}T00:00:00Z`);
}

/**
 * The tournament that isn't over yet (running, or set up for later), if any. Its end date is
 * today or later in the app time zone. The running one comes first.
 */
export function openTournament(client: Reader = db, now = new Date(), excludeId?: string) {
  return client.tournament.findFirst({
    where: {
      endsOn: { gte: localToday(now) },
      endedAt: null,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    orderBy: { startsOn: "asc" },
  });
}

/** Why a new tournament can't be made yet, or null if it can. */
export async function whyNoNewTournament(client: Reader = db, now = new Date()) {
  const open = await openTournament(client, now);
  return open
    ? `${open.name} runs until ${formatCalendarDate(open.endsOn)}. Start the next one after it ends.`
    : null;
}

/** Another tournament whose dates overlap these, for edits. */
export function overlapping(client: Reader, startsOn: Date, endsOn: Date, excludeId: string) {
  return client.tournament.findFirst({
    where: {
      id: { not: excludeId },
      endedAt: null,
      startsOn: { lte: endsOn },
      endsOn: { gte: startsOn },
    },
  });
}
