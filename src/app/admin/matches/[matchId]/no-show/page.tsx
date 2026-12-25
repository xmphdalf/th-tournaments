import { notFound, redirect } from "next/navigation";
import { entryName, firstName, matchLabel } from "@/components/admin/names";
import { NoShowForm } from "@/components/admin/no-show-form";
import { TournamentOverview } from "@/components/admin/overview";
import { luckyLoser, missingSides } from "@/components/admin/writes";
import { venueNoun } from "@/components/admin/setup-rules";
import { AppHeader } from "@/components/shell/app-header";
import { Sheet } from "@/components/ui/sheet";
import { db } from "@/lib/db";
import { formatDate, formatTime, formatWhen, localDayKey } from "@/lib/format";
import { gameName } from "@/lib/games";

// Mock: Admin-NoShow.dc.html and M-Admin-NoShow.dc.html (sheet over Admin-Games).
export default async function NoShowPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  const entry = {
    select: {
      id: true,
      group: true,
      name: true,
      members: { select: { personId: true, person: { select: { name: true } } } },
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
      scorerId: true,
      noShowAt: true,
      entryAId: true,
      entryBId: true,
      scorer: { select: { name: true } },
      nextMatch: { select: { label: true, scheduledAt: true } },
      entryA: entry,
      entryB: entry,
      game: {
        select: {
          id: true,
          sport: true,
          entryType: true,
          venueCount: true,
          tournament: true,
          entries: { select: { name: true, members: { select: { personId: true } } } },
        },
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
    ? localDayKey(match.scheduledAt) === localDayKey(new Date())
      ? `due ${formatTime(match.scheduledAt)} today`
      : `due ${formatWhen(match.scheduledAt)}`
    : null;
  const report = match.events[0];
  const reported = report
    ? ` · reported by ${firstName(report.by.name)} at ${formatTime(report.createdAt)}`
    : "";

  const suggestion =
    presentSide && match.stage === "KNOCKOUT" ? await luckyLoser(db, match, missing[0]!) : null;
  // "Or pick anyone not already in that event, except the match's own scorer" (req §9).
  const inGame = new Set(match.game.entries.flatMap((e) => e.members.map((m) => m.personId)));
  const candidates = presentSide
    ? (
        await db.person.findMany({
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      ).filter((p) => !inGame.has(p.id) && p.id !== match.scorerId)
    : [];
  const someoneElse = candidates.length > 0;
  // Doubles: replace just the missing partner, so the admin says which one isn't here.
  const outEntry = presentSide ? (missing[0] === "A" ? match.entryA : match.entryB) : null;
  const partners =
    match.game.entryType === "DOUBLES" && outEntry
      ? outEntry.members.map((m) => ({ id: m.personId, name: m.person.name }))
      : [];
  const noun = venueNoun(match.game.sport);
  const venues = Array.from({ length: match.game.venueCount }, (_, i) => `${noun} ${i + 1}`);
  if (match.venue && !venues.includes(match.venue)) venues.unshift(match.venue);

  const next = match.nextMatch;
  const nextWord = next?.label === "Final" ? "the final" : (next?.label ?? "the next round");
  // Pairs take plural verbs (#37): "Priya & Ananya go to SF 2".
  const pair = match.game.entryType === "DOUBLES";
  const [goes, wins, gets, is] = pair
    ? ["go", "win", "get", "are"]
    : ["goes", "wins", "gets", "is"];
  const walkoverText =
    match.stage === "KNOCKOUT"
      ? next
        ? `${present} ${goes} to ${nextWord}${next.scheduledAt ? ` on ${formatDate(next.scheduledAt)}` : ""}. ${goneName} ${is} out of ${name}.`
        : `${present} ${wins} ${name}. ${goneName} ${is} out of ${name}.`
      : `${present} ${gets} the win (2 pts). ${goneName}'s other games aren't affected.`;
  // Both missing (§9, decided 9 Dec): both lose. Not for the final, which needs a winner.
  const bothOutText =
    presentSide || (match.stage === "KNOCKOUT" && !next)
      ? null
      : match.stage === "KNOCKOUT"
        ? `Both are out of ${name}. Whoever reaches ${nextWord} from the other side goes through on a bye.`
        : "Both get a loss, with the rounds recorded as lost and no points. Their other matches aren't affected.";

  return (
    <>
      <div className="hidden md:block">
        <AppHeader mode="admin" active="tournament" />
        <TournamentOverview tournament={match.game.tournament} />
      </div>
      {/* The shared Sheet title is 22px; the NoShow mock is 24px. Override only here. */}
      <style>{`#ns-title { font-size: 24px; }`}</style>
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
          someoneElse={someoneElse}
          candidates={candidates}
          partners={partners}
          when={match.scheduledAt ? formatWhen(match.scheduledAt) : ""}
          at={match.scheduledAt?.toISOString() ?? null}
          venue={match.venue ?? venues[0] ?? ""}
          venues={venues}
          scorer={match.scorer ? firstName(match.scorer.name) : null}
          scorerNote="scoring this match"
          walkoverText={walkoverText}
          bothOutText={bothOutText}
          closeHref="/admin"
        />
      </Sheet>
    </>
  );
}
