/** Reads for the hand-edit sheets (requirements §13, 8 Dec). Pages call these after the guard. */
import { db } from "@/lib/db";
import type { Option } from "./draw-forms";
import { entryName, shortNames } from "./names";

/** The game's current entries, named, with their group. */
export async function drawEntries(gameId: string) {
  const entries = await db.entry.findMany({
    where: { gameId, replacedBy: null, withdrawnAt: null },
    select: {
      id: true,
      group: true,
      name: true,
      members: { select: { personId: true, person: { select: { name: true } } } },
    },
    orderBy: [{ group: "asc" }, { id: "asc" }],
  });
  const options: Option[] = entries
    .map((e) => ({ id: e.id, name: entryName(e), note: e.group ? `Group ${e.group}` : undefined }))
    .sort((x, y) => (x.note ?? "").localeCompare(y.note ?? "") || x.name.localeCompare(y.name));
  return { entries, options };
}

/** Scorers to pick from for an added match (people marked as scorers). */
export async function scorerPool() {
  const pool = await db.person.findMany({
    where: { isScorer: true },
    select: { id: true, name: true },
    orderBy: { createdAt: "asc" },
  });
  const short = shortNames(pool.map((p) => p.name));
  return pool.map((p) => ({ id: p.id, name: short(p.name), personIds: [p.id] }));
}
