import { notFound, redirect } from "next/navigation";
import { entryName, firstName, matchLabel } from "@/components/admin/names";
import { NoShowForm } from "@/components/admin/no-show-form";
import { TournamentOverview } from "@/components/admin/overview";
import { venueNoun } from "@/components/admin/setup-rules";
import { luckyLoser, missingSides } from "@/components/admin/writes";
import { AppHeader } from "@/components/shell/app-header";
import { Sheet } from "@/components/ui/sheet";
import { db } from "@/lib/db";
import { formatDate, formatTime, formatWhen, istDayKey } from "@/lib/format";
import { gameName } from "@/lib/games";

const PRONOUN: Record<string, { his: string; scoring: string }> = {
  male: { his: "his", scoring: "he's scoring" },
  female: { his: "her", scoring: "she's scoring" },
};

// Mock: design/mock/Admin-NoShow.dc.html and M-Admin-NoShow.dc.html (sheet over Admin-Games).
export default async function NoShowPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  const entry = {
    select: {
      id: true,
      group: true,
      members: { select: { personId: true, person: { select: { name: true, gender: true } } } },
    },
  } as const;
  const match = await db.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      gameId: true,
      label: true,
      stage: true,
      status: true,
      scheduledAt: true,
      venue: true,
      noShowAt: true,
      entryAId: true,
      entryBId: true,
      scorer: { select: { name: true, gender: true } },
      nextMatch: { select: { label: true, scheduledAt: true } },
      entryA: entry,
      entryB: entry,
      game: {
        select: { id: true, sport: true, entryType: true, venueCount: true, tournament: true },
      },
      events: {
        where: { type: "NO_SHOW" },
        orderBy: { seq: "desc" },
        take: 1,
        select: { createdAt: true, by: { select: { name: true } } },
      },
    },
  });
  if (!match) notFound();
  if (!match.noShowAt) redirect(`/admin/matches/${match.id}`);

  const missing = await missingSides(db, match.id);
  const name = gameName(match.game.sport, match.game.entryType);
  const label = matchLabel(match);
  const nameOf = (s: "A" | "B") => entryName(s === "A" ? match.entryA : match.entryB);
  const gone = missing.map(nameOf);
  const presentSide = missing.length === 1 ? (missing[0] === "A" ? "B" : "A") : null;
  const present = presentSide ? nameOf(presentSide) : null;
  const goneName = gone.join(" and ") || "A player";

  const due = match.scheduledAt
    ? istDayKey(match.scheduledAt) === istDayKey(new Date())
      ? `due ${formatTime(match.scheduledAt)} today`
      : `due ${formatWhen(match.scheduledAt)}`
    : null;
  const report = match.events[0];
  const reported = report
    ? ` · reported by ${firstName(report.by.name)} at ${formatTime(report.createdAt)}`
    : "";

  const suggestion =
    presentSide && match.stage === "KNOCKOUT" ? await luckyLoser(db, match, missing[0]!) : null;
  const others =
    presentSide && match.game.entryType === "SINGLES"
      ? await db.person.findMany({
          where: {
            entries: { none: { entry: { gameId: match.gameId } } },
            scoring: { none: { id: match.id } },
          },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : [];

  const next = match.nextMatch;
  const nextWord = next?.label === "Final" ? "the final" : (next?.label ?? "the next round");
  const walkoverText =
    match.stage === "KNOCKOUT"
      ? next
        ? `${present} goes to ${nextWord}${next.scheduledAt ? ` on ${formatDate(next.scheduledAt)}` : ""}. ${goneName} is out of ${name}.`
        : `${present} wins ${name}. ${goneName} is out of ${name}.`
      : `${present} gets the win (2 pts). ${goneName}'s other games aren't affected.`;

  const missingEntry =
    missing.length === 1 ? (missing[0] === "A" ? match.entryA : match.entryB) : null;
  const gender = missingEntry?.members.length === 1 ? missingEntry.members[0]!.person.gender : null;
  const rowPronoun = PRONOUN[gender ?? ""]?.his ?? `${goneName}'s`;
  const scorerNote = PRONOUN[match.scorer?.gender ?? ""]?.scoring ?? "scoring this match";

  const noun = venueNoun(match.game.sport);
  const venues = Array.from({ length: match.game.venueCount }, (_, i) => `${noun} ${i + 1}`);
  if (match.venue && !venues.includes(match.venue)) venues.unshift(match.venue);

  return (
    <>
      <div className="hidden md:block">
        <AppHeader mode="admin" active="tournament" />
        <TournamentOverview tournament={match.game.tournament} />
      </div>
      <Sheet
        eyebrow={[name, label, due].filter(Boolean).join(" · ")}
        title={`${goneName} didn't turn up`}
        subtitle={`${nameOf("A")} vs ${nameOf("B")}${reported}`}
        closeHref="/admin"
        titleId="ns-title"
      >
        <NoShowForm
          matchId={match.id}
          label={label}
          gameName={name}
          present={present}
          missing={goneName}
          suggestion={suggestion}
          others={others.map((o) => ({ id: o.id, name: o.name }))}
          scorer={match.scorer ? firstName(match.scorer.name) : null}
          scorerNote={scorerNote}
          walkoverText={walkoverText}
          rowPronoun={rowPronoun}
          when={match.scheduledAt ? formatWhen(match.scheduledAt) : ""}
          venue={match.venue ?? venues[0] ?? ""}
          venues={venues}
          closeHref="/admin"
        />
      </Sheet>
    </>
  );
}
