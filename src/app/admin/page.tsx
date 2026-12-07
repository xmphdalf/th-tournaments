import Link from "next/link";
import { TournamentOverview } from "@/components/admin/overview";
import { currentTournament } from "@/components/admin/data";
import { AppHeader } from "@/components/shell/app-header";
import { EmptyState } from "@/components/ui/empty-state";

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
          <EmptyState>
            No tournament running right now.{" "}
            <Link href="/admin/tournaments/new" className="font-semibold no-underline">
              New tournament
            </Link>
          </EmptyState>
        </main>
      )}
    </>
  );
}
