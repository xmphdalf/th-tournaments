"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { DAY_END_TIMES, FIRST_MATCH_TIMES } from "@/lib/fixtures";
import { formatDate } from "@/lib/format";
import { isParkedCricket, PLAYABLE_SPORTS, SPORT_ENTRY_TYPES, SPORT_NAME } from "@/lib/games";
import { applyImport, fillAddedGames } from "@/lib/import/apply";
import { planImport } from "@/lib/import/plan";
import { Forbidden, getViewer, requireAdmin } from "@/lib/permissions";
import {
  deleteTournament,
  endTournament,
  LifecycleError,
  reopenTournament,
  resetTournament,
} from "@/lib/tournament-lifecycle";
import { overlapping, whyNoNewTournament } from "@/lib/tournament-rules";
import { localInstant } from "@/lib/signup/rules";
import { setSignupLink } from "@/lib/signup/writes";
import { changeShareLink } from "@/lib/share-link";
import { allowedDomain } from "@/lib/config";
import { endOfDay, startOfDay } from "@/lib/zone";

/** A refusal the admin can act on, shown as the form error. */
class Refused extends Error {}

const MAX_FILE_BYTES = 2 * 1024 * 1024;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");

const schema = z
  .object({
    tournamentId: z.string().min(1).optional(),
    name: z.string().trim().min(1, "Give the tournament a name.").max(120),
    startsOn: day,
    endsOn: day,
    sports: z.array(z.enum(PLAYABLE_SPORTS)).min(1, "Tick at least one sport."),
    dayStart: z.coerce
      .number()
      .int()
      .refine((m) => FIRST_MATCH_TIMES.includes(m), "Pick when matches start each day."),
    dayEnd: z.coerce
      .number()
      .int()
      .refine((m) => DAY_END_TIMES.includes(m), "Pick when matches end each day."),
    daysOff: z.array(day).max(62),
    // New tournament only: open a sign-up link instead of the CSV (17 Dec).
    way: z.enum(["link", "csv"]).default("csv"),
    closesOn: day.optional(),
    closesAt: z.coerce
      .number()
      .int()
      .min(0)
      .max(24 * 60 - 1)
      .optional(),
    askPhone: z.boolean(),
    askGender: z.boolean(),
    file: z
      .instanceof(File)
      .refine((f) => f.size <= MAX_FILE_BYTES, "That file is too big.")
      .optional(),
  })
  .refine((v) => v.endsOn >= v.startsOn, { message: "The tournament ends before it starts." })
  .refine((v) => v.dayEnd >= v.dayStart + 30, {
    message: "Matches end before they start. Pick a later end time.",
  })
  .refine((v) => v.daysOff.every((d) => d >= v.startsOn && d <= v.endsOn), {
    message: "Days off must be inside the dates.",
  });

export type SaveResult = { ok: true; tournamentId: string } | { ok: false; error: string };

/**
 * New tournament / edit tournament. In one transaction: saves the tournament and its sports,
 * adds the game of each ticked sport that has only one kind (Pickleball doubles, Cricket teams),
 * removes games of unticked sports that aren't set up yet, then saves the CSV's registrations
 * with `applyImport`. Table Tennis, Carrom and Foosball get their games in the sport's own
 * set-up, where the admin picks singles, doubles or both (#53). A cricket game left from before
 * cricket was built ("Coming soon") becomes a real one when cricket is ticked (25 Dec).
 */
export async function saveTournament(formData: FormData): Promise<SaveResult> {
  try {
    const viewer = await getViewer();
    requireAdmin(viewer);
    if (!viewer.personId) throw new Forbidden();
    const byId = viewer.personId;

    const raw = formData.get("file");
    const v = schema.parse({
      tournamentId: formData.get("tournamentId") || undefined,
      name: formData.get("name"),
      startsOn: formData.get("startsOn"),
      endsOn: formData.get("endsOn"),
      sports: formData.getAll("sports"),
      dayStart: formData.get("dayStart"),
      dayEnd: formData.get("dayEnd"),
      daysOff: formData.getAll("daysOff"),
      way: formData.get("way") ?? undefined,
      closesOn: formData.get("closesOn") || undefined,
      closesAt: formData.get("closesAt") ?? undefined,
      askPhone: formData.get("askPhone") === "on",
      askGender: formData.get("askGender") === "on",
      file: raw instanceof File && raw.size > 0 ? raw : undefined,
    });
    const link = !v.tournamentId && v.way === "link";
    let closes: Date | null = null;
    if (link) {
      if (!v.closesOn || v.closesAt === undefined) throw new Refused("Pick when sign-ups close.");
      closes = localInstant(v.closesOn, v.closesAt);
      if (closes <= new Date()) throw new Refused("Pick a closing time that's still ahead.");
      if (closes >= localInstant(v.endsOn, 24 * 60))
        throw new Refused("Close sign-ups before the tournament ends.");
    }
    const plan = v.file && !link ? planImport(await v.file.text(), allowedDomain()) : null;
    const fileName = v.file?.name ?? "";

    const tournamentId = await db.$transaction(
      async (tx) => {
        const data = {
          name: v.name,
          startsOn: new Date(v.startsOn),
          endsOn: new Date(v.endsOn),
          sports: v.sports,
          dayStart: v.dayStart,
          dayEnd: v.dayEnd,
          daysOff: [...new Set(v.daysOff)].sort().map((d) => new Date(d)),
        };
        // One tournament at a time (requirements §2), checked under a lock so two saves can't race.
        await tx.$executeRaw`LOCK TABLE "Tournament" IN SHARE ROW EXCLUSIVE MODE`;
        if (!v.tournamentId) {
          const why = await whyNoNewTournament(tx);
          if (why) throw new Refused(why);
        } else {
          const clash = await overlapping(tx, data.startsOn, data.endsOn, v.tournamentId);
          if (clash) throw new Refused(`These dates overlap ${clash.name}.`);
          // Matches still to play must stay inside the dates (#47). Local days, so the end day counts.
          const outside = await tx.match.count({
            where: {
              game: { tournamentId: v.tournamentId },
              status: { notIn: ["DONE", "WALKOVER"] },
              OR: [
                { scheduledAt: { lt: startOfDay(data.startsOn) } },
                {
                  scheduledAt: { gte: endOfDay(data.endsOn) },
                },
              ],
            },
          });
          if (outside) {
            throw new Refused(
              `${outside} ${outside === 1 ? "match still to play falls" : "matches still to play fall"} outside these dates. Move ${outside === 1 ? "it" : "them"} first, or pick dates that cover ${outside === 1 ? "it" : "them"}.`,
            );
          }
          // A day off means no match that day (10 Dec): matches still to play on it move first.
          if (data.daysOff.length) {
            const onOff = await tx.match.findMany({
              where: {
                game: { tournamentId: v.tournamentId },
                status: { notIn: ["DONE", "WALKOVER"] },
                OR: data.daysOff.map((d) => ({
                  scheduledAt: {
                    gte: startOfDay(d),
                    lt: endOfDay(d),
                  },
                })),
              },
              select: { scheduledAt: true },
            });
            if (onOff.length) {
              const days = [...new Set(onOff.map((m) => formatDate(m.scheduledAt!)))].join(", ");
              const n = onOff.length;
              throw new Refused(
                `${n} ${n === 1 ? "match still to play is" : "matches still to play are"} on ${days}. Move ${n === 1 ? "it" : "them"} first (Edit match, or Redo the draw if nothing is played), or don't make it a day off.`,
              );
            }
          }
        }
        const t = v.tournamentId
          ? await tx.tournament.update({
              where: { id: v.tournamentId },
              data,
              select: { id: true },
            })
          : await tx.tournament.create({ data, select: { id: true } });

        const existing = await tx.game.findMany({
          where: { tournamentId: t.id },
          select: {
            id: true,
            sport: true,
            entryType: true,
            status: true,
            _count: { select: { matches: true } },
          },
        });
        const ticked = new Set<string>(v.sports);
        for (const g of existing) {
          if (ticked.has(g.sport)) continue;
          // Left from before cricket was built: hidden everywhere, and kept with its sign-ups.
          if (isParkedCricket(g)) continue;
          if (g.status !== "NOT_SET_UP" || g._count.matches > 0) {
            throw new Refused(`${SPORT_NAME[g.sport]} is already set up, so it can't be unticked.`);
          }
          await tx.game.delete({ where: { id: g.id } });
        }
        // One kind only: nothing to choose, so the game is there straight away.
        const wanted = [
          ...v.sports.flatMap((sport) =>
            SPORT_ENTRY_TYPES[sport].length === 1
              ? [{ sport, entryType: SPORT_ENTRY_TYPES[sport][0]! }]
              : [],
          ),
        ];
        const parked = existing.find(isParkedCricket);
        if (parked && ticked.has("CRICKET")) {
          await tx.game.update({ where: { id: parked.id }, data: { status: "NOT_SET_UP" } });
          // Everyone who ticked cricket on the form or the link plays in it.
          await fillAddedGames(tx, t.id, [parked]);
        }
        const fresh = wanted.filter(
          (w) => !existing.some((g) => g.sport === w.sport && g.entryType === w.entryType),
        );
        if (fresh.length) {
          await tx.game.createMany({
            data: fresh.map((g) => ({
              tournamentId: t.id,
              sport: g.sport,
              entryType: g.entryType,
              status: "NOT_SET_UP" as const,
            })),
          });
        }
        if (closes)
          await setSignupLink(tx, {
            tournamentId: t.id,
            closesAt: closes,
            askPhone: v.askPhone,
            askGender: v.askGender,
          });
        if (plan) await applyImport(tx, { tournamentId: t.id, byId, fileName, plan });
        else if (fresh.length) {
          // Games ticked now, after the upload: fill them from the saved form answers (#43).
          const added = await tx.game.findMany({
            where: {
              tournamentId: t.id,
              status: "NOT_SET_UP",
              registrations: { none: {} },
            },
            select: { id: true, sport: true, entryType: true },
          });
          await fillAddedGames(tx, t.id, added);
        }
        return t.id;
      },
      { timeout: 30_000 },
    );
    return { ok: true, tournamentId };
  } catch (error) {
    if (error instanceof Forbidden || error instanceof Refused) {
      return { ok: false, error: error.message };
    }
    if (error instanceof z.ZodError) {
      return { ok: false, error: error.issues[0]?.message ?? "That didn't work." };
    }
    throw error;
  }
}

const addSchema = z.object({
  tournamentId: z.string().min(1),
  sport: z.enum(PLAYABLE_SPORTS),
  entryTypes: z
    .array(z.enum(["SINGLES", "DOUBLES", "TEAM"]))
    .min(1, "Pick singles, doubles or both."),
});

export type AddResult = { ok: true; gameId: string } | { ok: false; error: string };

/**
 * A sport's own set-up (#53): adds the chosen kinds (singles, doubles or both) as games, signs
 * up everyone who ticked them on the form, and returns the first new game to set up next.
 */
export async function addSportGames(formData: FormData): Promise<AddResult> {
  try {
    requireAdmin(await getViewer());
    const v = addSchema.parse({
      tournamentId: formData.get("tournamentId"),
      sport: formData.get("sport"),
      entryTypes: formData.getAll("entryTypes"),
    });
    const kinds = SPORT_ENTRY_TYPES[v.sport].filter((k) => v.entryTypes.includes(k));
    if (!kinds.length) throw new Refused("Pick singles, doubles or both.");

    const gameId = await db.$transaction(async (tx) => {
      const t = await tx.tournament.findUnique({
        where: { id: v.tournamentId },
        select: { id: true, sports: true, games: { select: { sport: true, entryType: true } } },
      });
      if (!t) throw new Refused("That tournament is gone.");
      const fresh = kinds.filter(
        (k) => !t.games.some((g) => g.sport === v.sport && g.entryType === k),
      );
      if (!fresh.length) throw new Refused("Those games are already added.");
      if (!t.sports.includes(v.sport)) {
        await tx.tournament.update({
          where: { id: t.id },
          data: { sports: { push: v.sport } },
        });
      }
      const added = [];
      for (const entryType of fresh) {
        added.push(
          await tx.game.create({
            data: { tournamentId: t.id, sport: v.sport, entryType, status: "NOT_SET_UP" },
            select: { id: true, sport: true, entryType: true },
          }),
        );
      }
      await fillAddedGames(tx, t.id, added);
      return added[0]!.id;
    });
    return { ok: true, gameId };
  } catch (error) {
    if (error instanceof Forbidden || error instanceof Refused) {
      return { ok: false, error: error.message };
    }
    if (error instanceof z.ZodError) {
      return { ok: false, error: error.issues[0]?.message ?? "That didn't work." };
    }
    throw error;
  }
}

export type LifecycleState = { error: string; typed?: string } | undefined;

const lifecycleInput = z.object({ tournamentId: z.string().min(1) });

/** End, Reopen, Delete (10 Dec) or Reset (17 Dec): the admin is checked here, the rules in tournament-lifecycle. */
async function lifecycle(
  formData: FormData,
  work: (tournamentId: string) => Promise<string | void>,
): Promise<LifecycleState | { done: string | void }> {
  try {
    requireAdmin(await getViewer());
    const { tournamentId } = lifecycleInput.parse({ tournamentId: formData.get("tournamentId") });
    return { done: await work(tournamentId) };
  } catch (error) {
    if (error instanceof Forbidden || error instanceof LifecycleError) {
      return { error: error.message, typed: String(formData.get("confirm") ?? "") };
    }
    if (error instanceof z.ZodError) return { error: "That didn't work." };
    throw error;
  }
}

export async function endTournamentAction(_prev: LifecycleState, formData: FormData) {
  const r = await lifecycle(formData, (id) => db.$transaction((tx) => endTournament(tx, id)));
  if (r && "error" in r) return r;
  revalidatePath("/", "layout");
  redirect("/admin");
}

export async function reopenTournamentAction(_prev: LifecycleState, formData: FormData) {
  const r = await lifecycle(formData, (id) => db.$transaction((tx) => reopenTournament(tx, id)));
  if (r && "error" in r) return r;
  revalidatePath("/", "layout");
  redirect("/admin");
}

export async function deleteTournamentAction(_prev: LifecycleState, formData: FormData) {
  const typed = String(formData.get("confirm") ?? "");
  const r = await lifecycle(formData, (id) =>
    db.$transaction((tx) => deleteTournament(tx, id, typed), { timeout: 30_000 }),
  );
  if (r && "error" in r) return r;
  revalidatePath("/", "layout");
  redirect("/admin");
}

export async function resetTournamentAction(_prev: LifecycleState, formData: FormData) {
  const typed = String(formData.get("confirm") ?? "");
  const r = await lifecycle(formData, async (id) => {
    await db.$transaction((tx) => resetTournament(tx, id, typed), { timeout: 30_000 });
  });
  if (r && "error" in r) return r;
  revalidatePath("/", "layout");
  redirect("/admin");
}

export type ShareState = { error: string } | undefined;

const shareInput = z.object({
  tournamentId: z.string().min(1).max(64),
  change: z.enum(["on", "new", "off"]),
});

/** View-only link (21 Dec): turn it on, make a new one (the old stops working), or turn it off. */
export async function shareLinkAction(_prev: ShareState, formData: FormData): Promise<ShareState> {
  let tournamentId = "";
  try {
    requireAdmin(await getViewer());
    const v = shareInput.parse({
      tournamentId: formData.get("tournamentId"),
      change: formData.get("change"),
    });
    tournamentId = v.tournamentId;
    const exists = await db.tournament.count({ where: { id: v.tournamentId } });
    if (!exists) return { error: "This tournament isn't there any more." };
    await changeShareLink(db, v.tournamentId, v.change);
  } catch (error) {
    if (error instanceof Forbidden) return { error: error.message };
    if (error instanceof z.ZodError) return { error: "That didn't work." };
    throw error;
  }
  revalidatePath(`/admin/tournaments/${tournamentId}/edit`);
  redirect(`/admin/tournaments/${tournamentId}/edit#share-link`);
}

/** Private or Public before the first day (23 Dec). Saves at once; can be changed back. */
export async function setVisibilityAction(
  tournamentId: string,
  isPublic: boolean,
): Promise<{ error: string } | undefined> {
  try {
    requireAdmin(await getViewer());
    const v = z
      .object({ id: z.string().min(1).max(64), isPublic: z.boolean() })
      .parse({ id: tournamentId, isPublic });
    const saved = await db.tournament.updateMany({
      where: { id: v.id },
      data: { isPublic: v.isPublic },
    });
    if (!saved.count) return { error: "This tournament isn't there any more." };
  } catch (error) {
    if (error instanceof Forbidden) return { error: error.message };
    if (error instanceof z.ZodError) return { error: "That didn't work." };
    throw error;
  }
  revalidatePath("/admin");
  revalidatePath("/");
}
