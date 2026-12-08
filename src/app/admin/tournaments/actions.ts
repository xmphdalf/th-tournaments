"use server";

import { z } from "zod";
import type { EntryType, Sport } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { applyImport, fillAddedGames } from "@/lib/import/apply";
import { EVENT_GAMES, EVENT_KEYS, planImport } from "@/lib/import/plan";
import type { EventKey } from "@/lib/import/registrations";
import { Forbidden, getViewer, requireAdmin } from "@/lib/permissions";
import { overlapping, whyNoNewTournament } from "@/lib/tournament-rules";

/** A refusal the admin can act on, shown as the form error. */
class Refused extends Error {}

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const allowedDomain = (process.env.ALLOWED_EMAIL_DOMAIN ?? "techholding.co").toLowerCase();

/** The games an admin can tick. Box cricket is "Coming soon" and is always added. */
const TICKABLE = EVENT_KEYS.filter((k) => k !== "CRICKET") as [EventKey, ...EventKey[]];

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");

const schema = z
  .object({
    tournamentId: z.string().min(1).optional(),
    name: z.string().trim().min(1, "Give the tournament a name.").max(120),
    startsOn: day,
    endsOn: day,
    games: z.array(z.enum(TICKABLE)).min(1, "Tick at least one game."),
    file: z
      .instanceof(File)
      .refine((f) => f.size <= MAX_FILE_BYTES, "That file is too big.")
      .optional(),
  })
  .refine((v) => v.endsOn >= v.startsOn, { message: "The tournament ends before it starts." });

export type SaveResult = { ok: true; tournamentId: string } | { ok: false; error: string };

/**
 * New tournament / edit tournament. In one transaction: saves the tournament, adds a Game row
 * for each ticked game (plus box cricket, coming soon), removes unticked games that aren't set
 * up yet, then saves the CSV's registrations with `applyImport`.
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
      games: formData.getAll("games"),
      file: raw instanceof File && raw.size > 0 ? raw : undefined,
    });
    const plan = v.file ? planImport(await v.file.text(), allowedDomain) : null;
    const fileName = v.file?.name ?? "";

    const tournamentId = await db.$transaction(
      async (tx) => {
        const data = {
          name: v.name,
          startsOn: new Date(v.startsOn),
          endsOn: new Date(v.endsOn),
        };
        // One tournament at a time (requirements §2), checked under a lock so two saves can't race.
        await tx.$executeRaw`LOCK TABLE "Tournament" IN SHARE ROW EXCLUSIVE MODE`;
        if (!v.tournamentId) {
          const why = await whyNoNewTournament(tx);
          if (why) throw new Refused(why);
        } else {
          const clash = await overlapping(tx, data.startsOn, data.endsOn, v.tournamentId);
          if (clash) throw new Refused(`These dates overlap ${clash.name}.`);
          // Matches still to play must stay inside the dates (#47). IST days, so the end day counts.
          const outside = await tx.match.count({
            where: {
              game: { tournamentId: v.tournamentId },
              status: { notIn: ["DONE", "WALKOVER"] },
              OR: [
                { scheduledAt: { lt: new Date(data.startsOn.getTime() - 330 * 60_000) } },
                {
                  scheduledAt: { gte: new Date(data.endsOn.getTime() + (24 * 60 - 330) * 60_000) },
                },
              ],
            },
          });
          if (outside) {
            throw new Refused(
              `${outside} ${outside === 1 ? "match still to play falls" : "matches still to play fall"} outside these dates. Move ${outside === 1 ? "it" : "them"} first, or pick dates that cover ${outside === 1 ? "it" : "them"}.`,
            );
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
        const key = (sport: string, entryType: string) => `${sport}:${entryType}`;
        const have = new Map(existing.map((g) => [key(g.sport, g.entryType), g]));
        const wanted = [...v.games, "CRICKET" as const].map((k) => EVENT_GAMES[k]);
        const wantedKeys = new Set(wanted.map((g) => key(g.sport, g.entryType)));

        for (const g of existing) {
          if (wantedKeys.has(key(g.sport, g.entryType))) continue;
          if (g.status !== "NOT_SET_UP" || g._count.matches > 0) {
            throw new Forbidden("A game that is already set up can't be unticked.");
          }
          await tx.game.delete({ where: { id: g.id } });
        }
        const fresh = wanted.filter((g) => !have.has(key(g.sport, g.entryType)));
        if (fresh.length) {
          await tx.game.createMany({
            data: fresh.map((g) => ({
              tournamentId: t.id,
              sport: g.sport as Sport,
              entryType: g.entryType as EntryType,
              status: g.sport === "CRICKET" ? ("COMING_SOON" as const) : ("NOT_SET_UP" as const),
            })),
          });
        }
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
