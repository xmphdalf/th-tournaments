import { redirect } from "next/navigation";
import { DEFAULT_DAY_END, DEFAULT_DAY_START } from "@/lib/fixtures";
import { PLAYABLE_SPORTS } from "@/lib/games";
import { requireAdminSession } from "@/lib/guards";
import { whyNoNewTournament } from "@/lib/tournament-rules";
import { TournamentPageShell } from "../page-shell";
import { TournamentForm } from "../tournament-form";

// Mocks: design/mock/Admin-NewTournament.dc.html, M-Admin-NewTournament.dc.html.
export default async function AdminTournamentsNewPage() {
  await requireAdminSession();
  // Only one tournament at a time: the button is disabled, and so is the address (requirements §2).
  if (await whyNoNewTournament()) redirect("/admin");
  return (
    <TournamentPageShell
      title="New tournament"
      intro="Name it, pick the sports, then upload the registrations from your Google Form."
    >
      <TournamentForm
        mode="new"
        initial={{
          name: "",
          startsOn: "",
          endsOn: "",
          dayStart: DEFAULT_DAY_START,
          dayEnd: DEFAULT_DAY_END,
          daysOff: [],
          sports: [...PLAYABLE_SPORTS],
          lastImport: null,
        }}
      />
    </TournamentPageShell>
  );
}
