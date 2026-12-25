import Link from "next/link";
import { notFound } from "next/navigation";
import { RulesEditor } from "@/components/admin/rules-editor";
import { AppHeader } from "@/components/shell/app-header";
import { db } from "@/lib/db";
import { gameName, isParkedCricket } from "@/lib/games";
import { requireAdminSession } from "@/lib/guards";
import { rulesOf, STAGES } from "@/lib/scoring/rules";

// A game's rules after its fixtures exist (requirements §7, §13 "Rules editor", 8 Dec). No mock:
// Admin-NewGame's header and its "Rules & scoring" editor.
export default async function GameRulesPage({ params }: { params: Promise<{ gameId: string }> }) {
  await requireAdminSession();
  const { gameId } = await params;
  const game = await db.game.findUnique({
    where: { id: gameId },
    include: {
      _count: {
        select: {
          matches: { where: { status: { in: ["UPCOMING", "WAITING"] } } },
        },
      },
    },
  });
  if (!game || isParkedCricket(game)) notFound();
  const all = await db.match.count({ where: { gameId } });
  const notStarted = game._count.matches;
  const name = gameName(game.sport, game.entryType);
  const back = `/admin/games/${game.id}`;

  return (
    <>
      <AppHeader mode="admin" active="tournament" back={{ label: name, href: back }} />
      <main className="mx-auto flex max-w-[760px] flex-col gap-[30px] px-5 pt-5 pb-6 leading-[normal] text-ink md:gap-9 md:px-8 md:pt-10 md:pb-20">
        <div>
          <Link
            href={back}
            className="hidden h-11 items-center text-sm font-medium text-muted no-underline md:inline-flex"
          >
            &lt; {name}
          </Link>
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em] md:mt-1.5 md:text-[32px]">
            Rules · {name}
          </h1>
          <p className="mt-1.5 mb-0 text-sm leading-[1.5] text-muted md:mt-2 md:text-[15px] md:leading-[normal]">
            Matches not started play by the new rules.
          </p>
        </div>
        <RulesEditor
          gameId={game.id}
          sport={game.sport}
          initial={rulesOf(game.sport, game.rules)}
          stages={game.format ? STAGES[game.format] : ["group", "knockout", "semi", "final"]}
          notStarted={game.status === "NOT_SET_UP" ? null : notStarted}
          started={all - notStarted}
          doneHref={back}
        />
      </main>
    </>
  );
}
