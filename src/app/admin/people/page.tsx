import Link from "next/link";
import { PlusIcon, SearchIcon } from "@/components/people/icons";
import { RoleChip } from "@/components/people/role-chip";
import { AppHeader } from "@/components/shell/app-header";
import { AddScorerForm, EditPersonForm } from "@/components/people/person-forms";
import { Sheet } from "@/components/ui/sheet";
import { AdminError } from "@/components/admin/writes";
import { currentTournament } from "@/components/admin/data";
import { withdrawPreview } from "@/components/admin/draw-writes";
import { WithdrawConfirm } from "@/components/people/withdraw";
import { ResetLoginConfirm } from "@/components/people/reset-login";
import { db } from "@/lib/db";
import { gameName } from "@/lib/games";
import { requireAdminSession } from "@/lib/guards";
import { findLogins, isAllowedAddress, resetLoginPlan } from "@/lib/people";
import { getPeople } from "@/lib/queries/site";
import { allowedDomain } from "@/lib/config";

// Mocks: Admin-People.dc.html, M-Admin-People.dc.html.
// Phone numbers show here only: this page is admin-only.

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export default async function AdminPeoplePage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    add?: string;
    edit?: string;
    game?: string;
    already?: string;
    withdraw?: string;
    reset?: string;
  }>;
}) {
  const viewer = await requireAdminSession();
  const { q, add, edit, game, already, withdraw, reset } = await searchParams;
  const madeScorer = already
    ? await db.person.findUnique({ where: { id: already }, select: { name: true } })
    : null;
  const { counts, rows, gameLabel } = await getPeople(q, new Date(), game);
  // "Add a scorer" and "Edit" open as a sheet over the list (?add=1, ?edit=<personId>).
  const keep = (extra: string) => {
    const params = new URLSearchParams({ ...(q ? { q } : {}), ...(game ? { game } : {}) });
    if (extra) params.set(extra.split("=")[0]!, extra.split("=")[1]!);
    const s = params.toString();
    return s ? `/admin/people?${s}` : "/admin/people";
  };
  const closeHref = keep("");
  const editing = edit
    ? await db.person.findUnique({
        where: { id: edit },
        select: { id: true, name: true, email: true, phone: true, isScorer: true, isAdmin: true },
      })
    : null;
  // Admin can be turned on only for someone with an account, and never off for yourself (§13).
  const adminLock = !editing
    ? null
    : editing.id === viewer.personId
      ? "self"
      : !editing.isAdmin &&
          !(await db.user.findUnique({ where: { email: editing.email }, select: { id: true } }))
        ? "no-account"
        : null;
  // The games they play in this tournament, each with Withdraw (§9.4).
  const tournament = editing ? await currentTournament() : null;
  const entries =
    editing && tournament
      ? await db.entry.findMany({
          where: {
            members: { some: { personId: editing.id } },
            game: { tournamentId: tournament.id },
            replacedBy: null,
          },
          select: {
            id: true,
            withdrawnAt: true,
            game: { select: { sport: true, entryType: true, status: true } },
          },
          orderBy: [{ game: { sport: "asc" } }, { game: { entryType: "asc" } }],
        })
      : [];
  const playing = entries.map((e) => ({
    key: e.id,
    name: gameName(e.game.sport, e.game.entryType),
    note: e.withdrawnAt
      ? "Withdrawn"
      : e.game.status === "ENDED"
        ? "Ended"
        : e.game.status === "NOT_SET_UP"
          ? "Not set up"
          : "In the draw",
    href:
      e.withdrawnAt || e.game.status !== "RUNNING"
        ? null
        : keep(`edit=${editing!.id}`) + `&withdraw=${e.id}`,
  }));
  const leaving =
    editing && withdraw && playing.some((p) => p.key === withdraw && p.href)
      ? await withdrawPreview(db, withdraw).catch((err) =>
          err instanceof AdminError ? { error: err.message } : Promise.reject(err),
        )
      : null;
  // Reset login (17 Dec, requirements §13): their logins, and what resetting would do.
  const logins = editing ? await findLogins(db, editing.email) : [];
  const resetting =
    editing && reset && !leaving
      ? resetLoginPlan({ person: editing, logins, actorId: viewer.personId })
      : null;
  const summary = `${plural(counts.people, "person", "people")} · ${plural(counts.admins, "admin", "admins")} · ${plural(counts.scorers, "scorer", "scorers")}`;

  const search = (className: string) => (
    <form role="search" action="/admin/people" className={className}>
      {game && <input type="hidden" name="game" value={game} />}
      <label className="flex h-12 items-center gap-2.5 rounded-xl border border-border-strong px-3.5 md:h-11 md:w-[280px] md:rounded-[10px]">
        <SearchIcon />
        <input
          type="text"
          name="q"
          defaultValue={q ?? ""}
          aria-label="Search people"
          placeholder="Search"
          className="min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-none placeholder:text-placeholder"
        />
      </label>
    </form>
  );

  return (
    <>
      <AppHeader mode="admin" active="people" />
      <main className="mx-auto flex max-w-[1344px] flex-col gap-4 px-5 pt-5 pb-8 leading-[normal] text-ink md:gap-7 md:px-8 md:pt-10 md:pb-20">
        {/* Phone header */}
        <div className="flex items-center justify-between md:hidden">
          <div>
            <h1 className="m-0 text-[26px] font-bold tracking-[-0.02em]">People</h1>
            <div className="mt-1 text-[13px] text-muted">{summary}</div>
          </div>
          <Link
            href={keep("add=1")}
            aria-label="Add a scorer"
            className="flex size-12 items-center justify-center rounded-[14px] bg-brand text-white hover:text-white"
          >
            <PlusIcon size={20} />
          </Link>
        </div>
        {search("md:hidden")}

        {/* Desktop header */}
        <div className="hidden flex-wrap items-center gap-3 md:flex">
          <h1 className="m-0 text-[32px] font-bold tracking-[-0.02em]">People</h1>
          <span className="text-[15px] text-muted">{summary}</span>
          <span className="flex-1" />
          {search("")}
          <Link
            href={keep("add=1")}
            className="inline-flex h-11 items-center gap-1.5 rounded-[10px] bg-brand px-[18px] text-[14px] font-semibold text-white no-underline hover:bg-brand-dark hover:text-white"
          >
            <PlusIcon size={15} />
            Add a scorer
          </Link>
        </div>

        {madeScorer && (
          <p role="status" className="m-0 rounded-xl bg-brand-tint px-4 py-3 text-[14px] text-ink">
            {madeScorer.name} was already in People. They&apos;re a scorer now.
          </p>
        )}

        {gameLabel && (
          <p className="m-0 text-[14px] text-muted-2">
            Playing in <b className="text-ink">{gameLabel}</b> · {rows.length}{" "}
            <Link href={q ? `/admin/people?q=${encodeURIComponent(q)}` : "/admin/people"}>
              Show everyone
            </Link>
          </p>
        )}
        {/* Phone list */}
        <ul className="m-0 list-none p-0 md:hidden">
          {rows.map((p) => (
            <li key={p.id}>
              <Link
                href={keep(`edit=${p.id}`)}
                className="flex items-center gap-3 border-t border-divider py-3 text-ink no-underline hover:text-ink"
              >
                <span className="flex size-10 flex-none items-center justify-center rounded-full bg-chip text-[12px] font-bold">
                  {p.initials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">{p.name}</span>
                  <span className="mt-0.5 block truncate text-[12.5px] text-muted">
                    {p.email} ·{" "}
                    {p.games.length ? plural(p.games.length, "game", "games") : "not playing"}
                  </span>
                  {p.outsideDomain && <OutsideDomain />}
                </span>
                <RoleChip role={p.role} />
              </Link>
            </li>
          ))}
        </ul>

        {/* Desktop table */}
        <table className="hidden w-full border-collapse text-[15px] md:table [&_:is(th,td):not(:last-child)]:pr-4">
          <thead>
            <tr className="text-left text-[13px] text-muted">
              <th scope="col" className="pb-3 font-semibold">
                Name
              </th>
              <th scope="col" className="pb-3 font-semibold">
                Email
              </th>
              <th scope="col" className="pb-3 font-semibold">
                Phone
              </th>
              <th scope="col" className="pb-3 font-semibold">
                Role
              </th>
              <th scope="col" className="pb-3 font-semibold">
                Playing in
              </th>
              <th scope="col" className="w-[60px] pb-3 font-semibold">
                <span className="sr-only">Edit</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="border-t border-divider">
                <td className="py-3">
                  <span className="flex items-center gap-3">
                    <span className="flex size-9 flex-none items-center justify-center rounded-full bg-chip text-[12px] font-bold">
                      {p.initials}
                    </span>
                    <span className="font-semibold">{p.name}</span>
                  </span>
                </td>
                <td className="py-3 text-muted-2">
                  {p.email}
                  {p.outsideDomain && <OutsideDomain />}
                </td>
                <td className="py-3 whitespace-nowrap text-muted-2 tabular-nums">
                  {p.phone ?? "—"}
                </td>
                <td className="py-3">
                  <RoleChip role={p.role} />
                </td>
                <td className="py-3 text-muted-2">{p.games.join(", ") || "—"}</td>
                <td className="py-3 text-right">
                  <Link
                    href={keep(`edit=${p.id}`)}
                    aria-label={`Edit ${p.name}`}
                    className="inline-flex h-11 items-center text-[14px] font-semibold text-brand no-underline"
                  >
                    Edit
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="m-0 hidden text-[13px] text-muted md:block">
          People come in from the tournament registrations (New tournament). Scorers see the matches
          you assign them; anyone can be a player and a scorer, but never in their own match.
        </p>
      </main>
      {add && (
        <Sheet eyebrow="People" title="Add a scorer" closeHref={closeHref}>
          <AddScorerForm q={q ?? ""} closeHref={closeHref} />
        </Sheet>
      )}
      {editing && leaving && (
        <Sheet
          eyebrow={
            "entry" in leaving
              ? gameName(leaving.entry.game.sport, leaving.entry.game.entryType)
              : "People"
          }
          title={`Withdraw ${"who" in leaving ? leaving.who : editing.name}`}
          closeHref={keep(`edit=${editing.id}`)}
        >
          <WithdrawConfirm
            entryId={withdraw!}
            backHref={keep(`edit=${editing.id}`)}
            closeHref={keep(`edit=${editing.id}`)}
            changes={"text" in leaving ? leaving.text : leaving.error}
            blocked={!("plan" in leaving) || "error" in leaving.plan}
            label={
              "entry" in leaving
                ? `Withdraw from ${gameName(leaving.entry.game.sport, leaving.entry.game.entryType)}`
                : "Withdraw"
            }
          />
        </Sheet>
      )}
      {editing && resetting && (
        <Sheet
          eyebrow="People"
          title={`Reset ${editing.name}'s login`}
          closeHref={keep(`edit=${editing.id}`)}
        >
          <ResetLoginConfirm
            personId={editing.id}
            backHref={keep(`edit=${editing.id}`)}
            closeHref={keep(`edit=${editing.id}`)}
            changes={"text" in resetting ? resetting.text : resetting.error}
            blocked={"error" in resetting}
          />
        </Sheet>
      )}
      {editing && !leaving && !resetting && (
        <Sheet eyebrow="People" title={`Edit ${editing.name}`} closeHref={closeHref}>
          <EditPersonForm
            q={q ?? ""}
            closeHref={closeHref}
            person={editing}
            adminLock={adminLock}
            canSignIn={isAllowedAddress(editing.email)}
            games={playing}
            login={{
              emails: logins.map((l) => l.email),
              // Hidden where it can never work (yourself, admins), like Withdraw.
              resetHref:
                logins.length && editing.id !== viewer.personId && !editing.isAdmin
                  ? keep(`edit=${editing.id}`) + "&reset=1"
                  : null,
            }}
          />
        </Sheet>
      )}
    </>
  );
}

/** "Isn't on example.com, so they can't sign in" (requirements §5.4); Edit fixes it. */
function OutsideDomain() {
  return (
    <span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-semibold text-warn">
      <span aria-hidden="true" className="size-1.5 flex-none rounded-full bg-warn-dot" />
      Isn&apos;t on {allowedDomain()}, so they can&apos;t sign in
    </span>
  );
}
