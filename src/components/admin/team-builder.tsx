"use client";

import { cn } from "@/lib/cn";
import { teamsProblem, type Team } from "@/lib/cricket/teams";

type Person = { id: string; name: string };

const INPUT =
  "h-12 min-w-0 rounded-[10px] border border-border-strong bg-white px-3 text-[15px] font-medium text-ink md:h-11 md:px-3.5";

/**
 * Cricket set-up (25 Dec): the admin makes the teams from everyone who signed up for cricket.
 * "Share out players" deals everyone out in sign-up order; then anyone can be moved to another
 * team, or left out. Pure UI: the teams are saved with the fixtures (Generate).
 */
export function TeamBuilder({
  people,
  teams,
  onChange,
  first,
  players,
}: {
  people: Person[];
  teams: Team[];
  onChange: (teams: Team[]) => void;
  /** Short names (first names, with an initial where two share one). */
  first: (name: string) => string;
  /** Players per side from the rules, for the suggested number of teams. */
  players: number;
}) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const placed = new Set(teams.flatMap((t) => t.members));
  const loose = people.filter((p) => !placed.has(p.id));
  const problem = teamsProblem(teams);

  function setCount(n: number) {
    const count = Math.max(2, Math.min(16, n || 2));
    if (count > teams.length) {
      const extra = Array.from({ length: count - teams.length }, (_, i) => ({
        name: `Team ${teams.length + i + 1}`,
        members: [],
      }));
      onChange([...teams, ...extra]);
    } else {
      onChange(teams.slice(0, count));
    }
  }

  function shareOut() {
    // In sign-up order, one each in turn: the admin then swaps people to balance the sides.
    const next = teams.map((t) => ({ ...t, members: [] as string[] }));
    people.forEach((p, i) => next[i % next.length]!.members.push(p.id));
    onChange(next);
  }

  function move(personId: string, to: number | null) {
    const next = teams.map((t) => ({ ...t, members: t.members.filter((m) => m !== personId) }));
    if (to !== null) next[to]!.members.push(personId);
    onChange(next);
  }

  function rename(i: number, name: string) {
    onChange(teams.map((t, j) => (j === i ? { ...t, name } : t)));
  }

  const suggested = Math.max(2, Math.round(people.length / players));

  return (
    <div className="flex flex-col gap-3 md:gap-4">
      <div className="flex flex-wrap items-end gap-2.5 md:gap-3">
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold md:text-[13.5px]">
          How many teams
          <input
            type="number"
            inputMode="numeric"
            min={2}
            max={16}
            value={teams.length}
            onChange={(e) => setCount(Number(e.target.value))}
            className={cn(INPUT, "w-28")}
          />
        </label>
        <button
          type="button"
          onClick={shareOut}
          disabled={people.length === 0}
          className="inline-flex h-12 items-center rounded-xl border border-border-strong bg-white px-4 text-[14.5px] font-semibold text-ink disabled:opacity-50 md:h-11"
        >
          Share out players
        </button>
        <span className="pb-3 text-[13px] text-muted md:pb-2.5">
          {players} a side, so about {suggested} {suggested === 1 ? "team" : "teams"}
        </span>
      </div>

      <ul className="m-0 grid list-none gap-2.5 p-0 md:grid-cols-2 md:gap-3">
        {teams.map((t, i) => (
          <li
            key={i}
            className="flex flex-col gap-2.5 rounded-[14px] border border-border p-3.5 md:p-4"
          >
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor={`team-${i}`}>
                Team {i + 1} name
              </label>
              <input
                id={`team-${i}`}
                value={t.name}
                maxLength={40}
                onChange={(e) => rename(i, e.target.value)}
                className={cn(INPUT, "flex-1 font-bold")}
              />
              <span className="flex-none text-[13px] text-muted tabular-nums">
                {t.members.length} {t.members.length === 1 ? "player" : "players"}
              </span>
            </div>
            {t.members.length ? (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {t.members.map((id) => {
                  const p = byId.get(id);
                  if (!p) return null;
                  return (
                    <li
                      key={id}
                      className="flex min-h-11 items-center justify-between gap-2 rounded-xl bg-surface pr-1 pl-3.5 text-[15px] font-semibold"
                    >
                      <span className="min-w-0 truncate">{first(p.name)}</span>
                      <select
                        aria-label={`Move ${p.name}`}
                        value={i}
                        onChange={(e) =>
                          move(id, e.target.value === "out" ? null : Number(e.target.value))
                        }
                        className="h-10 max-w-[55%] flex-none rounded-[10px] border border-border-strong bg-white px-2 text-sm font-semibold text-ink"
                      >
                        {teams.map((o, j) => (
                          <option key={j} value={j}>
                            {o.name.trim() || `Team ${j + 1}`}
                          </option>
                        ))}
                        <option value="out">Not playing</option>
                      </select>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="m-0 text-[13px] text-muted">
                Nobody yet. Share out players, or add people from the list below.
              </p>
            )}
          </li>
        ))}
      </ul>

      {loose.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="m-0 text-[14px] font-bold">
            Not in a team yet <span className="font-medium text-muted">· {loose.length}</span>
          </h3>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 md:flex-row md:flex-wrap md:gap-2">
            {loose.map((p) => (
              <li
                key={p.id}
                className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-dashed border-warn-dot bg-warn-bg pr-1.5 pl-3.5 text-[15px] font-semibold text-warn md:min-h-11 md:rounded-full"
              >
                <span className="min-w-0 truncate">{first(p.name)}</span>
                <select
                  aria-label={`Team for ${p.name}`}
                  value=""
                  onChange={(e) => move(p.id, Number(e.target.value))}
                  className="h-10 flex-none rounded-[10px] border border-border-strong bg-white px-2 text-sm font-semibold text-ink md:h-9 md:rounded-full"
                >
                  <option value="" disabled>
                    Add to team
                  </option>
                  {teams.map((o, j) => (
                    <option key={j} value={j}>
                      {o.name.trim() || `Team ${j + 1}`}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        </div>
      )}
      {problem && (
        <p className="m-0 text-[13px] font-semibold text-warn md:text-[13.5px]">{problem}</p>
      )}
    </div>
  );
}
