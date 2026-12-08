import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { PLAYABLE_SPORTS } from "@/lib/games";
import { requireAdminSession } from "@/lib/guards";
import { EVENT_GAMES, EVENT_KEYS } from "@/lib/import/plan";
import { TournamentPageShell } from "../../page-shell";
import { TournamentForm } from "../../tournament-form";

// Mocks: design/mock/Admin-EditTournament.dc.html (= Admin-NewTournament in edit mode),
// M-Admin-EditTournament.dc.html.
export default async function AdminTournamentEditPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  await requireAdminSession();
  const { tournamentId } = await params;
  const t = await db.tournament.findUnique({
    where: { id: tournamentId },
    select: {
      id: true,
      name: true,
      startsOn: true,
      endsOn: true,
      sports: true,
      games: { select: { id: true, sport: true, entryType: true, status: true } },
      imports: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { fileName: true, responses: true, createdAt: true },
      },
    },
  });
  if (!t) notFound();
  // Ticked sports, and any sport that has games from before sports were saved.
  const sports = PLAYABLE_SPORTS.filter(
    (sp) => t.sports.includes(sp) || t.games.some((g) => g.sport === sp),
  );
  // A sport with a game set up can't be unticked; the note shows its status (§11).
  const lockedSports = Object.fromEntries(
    sports.flatMap((sp) => {
      const set = t.games.filter((g) => g.sport === sp && g.status !== "NOT_SET_UP");
      if (!set.length) return [];
      return [[sp, set.every((g) => g.status === "ENDED") ? "Ended" : "Running"] as const];
    }),
  );
  const last = t.imports[0];
  // "Choose pair" / "Pick partner" open the game's set-up while it isn't set up yet.
  const setupIds = Object.fromEntries(
    EVENT_KEYS.flatMap((k) => {
      const g = t.games.find(
        (x) => x.sport === EVENT_GAMES[k].sport && x.entryType === EVENT_GAMES[k].entryType,
      );
      return g && g.status === "NOT_SET_UP" ? [[k, g.id]] : [];
    }),
  );
  // Games already set up: the re-upload keeps their fixtures and pairs (#48).
  const setUpEvents = EVENT_KEYS.filter((k) =>
    t.games.some(
      (x) =>
        x.sport === EVENT_GAMES[k].sport &&
        x.entryType === EVENT_GAMES[k].entryType &&
        x.status !== "NOT_SET_UP" &&
        x.status !== "COMING_SOON",
    ),
  );
  const day = (d: Date) => d.toISOString().slice(0, 10);

  return (
    <TournamentPageShell
      title={`Edit ${t.name}`}
      intro="Change dates or sports, or upload a newer CSV of the registrations."
    >
      <TournamentForm
        mode="edit"
        initial={{
          id: t.id,
          name: t.name,
          startsOn: day(t.startsOn),
          endsOn: day(t.endsOn),
          sports,
          lockedSports,
          setupIds,
          setUpEvents,
          lastImport: last
            ? {
                fileName: last.fileName,
                text: `Uploaded ${formatDate(last.createdAt)} · ${last.responses} responses`,
              }
            : null,
        }}
      />
    </TournamentPageShell>
  );
}
