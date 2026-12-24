import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { DEFAULT_DAY_END, DEFAULT_DAY_START } from "@/lib/fixtures";
import { PLAYABLE_SPORTS } from "@/lib/games";
import { requireAdminSession } from "@/lib/guards";
import { publicOrigin, withoutScheme } from "@/lib/site-origin";
import { whyNoNewTournament } from "@/lib/tournament-rules";
import { TournamentPageShell } from "../page-shell";
import { TournamentForm } from "../tournament-form";

// Mocks: design/mock/Admin-NewTournament.dc.html, M-Admin-NewTournament.dc.html.
export default async function AdminTournamentsNewPage() {
  await requireAdminSession();
  // Only one tournament at a time: the button is disabled, and so is the address (requirements §2).
  if (await whyNoNewTournament()) redirect("/admin");
  const siteHost = withoutScheme(publicOrigin(process.env.BETTER_AUTH_URL, await headers()));
  return (
    <TournamentPageShell
      title="New tournament"
      intro="Name it, pick the sports, then choose how people sign up."
    >
      <TournamentForm
        mode="new"
        siteHost={siteHost}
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
