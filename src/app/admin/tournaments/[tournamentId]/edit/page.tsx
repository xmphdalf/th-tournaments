import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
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
      games: { select: { id: true, sport: true, entryType: true, status: true } },
      imports: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { fileName: true, responses: true, createdAt: true },
      },
    },
  });
  if (!t) notFound();
  const games = EVENT_KEYS.filter((k) =>
    t.games.some(
      (g) => g.sport === EVENT_GAMES[k].sport && g.entryType === EVENT_GAMES[k].entryType,
    ),
  ).filter((k) => k !== "CRICKET");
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
      intro="Change dates or games, or upload a newer CSV of the registrations."
    >
      <TournamentForm
        mode="edit"
        initial={{
          id: t.id,
          name: t.name,
          startsOn: day(t.startsOn),
          endsOn: day(t.endsOn),
          games,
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
