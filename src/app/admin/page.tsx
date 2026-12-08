import { TournamentOverview } from "@/components/admin/overview";
import { currentTournament } from "@/components/admin/data";
import { AppHeader } from "@/components/shell/app-header";
import { ButtonLink } from "@/components/ui/button";

// Mock: design/mock/Admin-Games.dc.html and M-Admin-Games.dc.html.
export default async function AdminPage() {
  const tournament = await currentTournament();
  return (
    <>
      <AppHeader mode="admin" active="tournament" />
      {tournament ? (
        <TournamentOverview tournament={tournament} />
      ) : (
        <main className="mx-auto flex max-w-[1280px] flex-col gap-6 px-5 pt-5 pb-8 md:px-8 md:pt-10">
          {/* Same as Home: the heading and one primary button (#2). */}
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:text-[32px]">
            No tournament running right now
          </h1>
          <ButtonLink href="/admin/tournaments/new" className="self-start">
            New tournament
          </ButtonLink>
        </main>
      )}
    </>
  );
}
