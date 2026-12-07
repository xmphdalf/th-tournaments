import { requireAdminSession } from "@/lib/guards";
import { TournamentPageShell } from "../page-shell";
import { TournamentForm } from "../tournament-form";

// Mocks: design/mock/Admin-NewTournament.dc.html, M-Admin-NewTournament.dc.html.
export default async function AdminTournamentsNewPage() {
  await requireAdminSession();
  return (
    <TournamentPageShell
      title="New tournament"
      intro="Name it, pick the games, then upload the registrations from your Google Form."
    >
      <TournamentForm
        mode="new"
        initial={{
          name: "",
          startsOn: "",
          endsOn: "",
          games: [
            "TT_SINGLES",
            "TT_DOUBLES",
            "CARROM_SINGLES",
            "CARROM_DOUBLES",
            "FOOSBALL_SINGLES",
            "PICKLEBALL_DOUBLES",
          ],
          lastImport: null,
        }}
      />
    </TournamentPageShell>
  );
}
