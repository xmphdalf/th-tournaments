// Imports past cricket players from a cricket history database (SQLite) into the CricketPlayer
// table, for the score card on the Coming soon page.
//
//   npm run cricket:import -- path/to/cricket-history.db            # dry run: checks and counts
//   npm run cricket:import -- path/to/cricket-history.db --apply    # writes, in one transaction
//   npm run cricket:import -- path/to/cricket-history.db --export out.txt
//   npm run cricket:import -- --from-env --apply                    # what `npm run release` runs
//
// The .db file has tables players, ratings (player_id, rating 0 to 100), matches, match_players,
// batting, bowling, fielding and tournaments, and an optional about (name, value) with a
// version. It may hold mobile numbers and emails: keep it out of the repo. Mobile numbers are not
// copied. A hosted database is often only reachable from inside the host, so for it the players
// go in the CRICKET_HISTORY variable (made by --export: gzipped JSON, base64) and the release
// step imports them. With no CRICKET_HISTORY it does nothing. Running it again is safe: rows are matched by player id, a link an admin fixed is
// kept, and players no longer in the file are removed.
import "dotenv/config";
import { gunzipSync, gzipSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { db } from "../src/lib/db";
import { importProblems, linkPeople, type HistoryPlayer } from "../src/lib/cricket/history";

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0);
const text = (v: unknown) =>
  typeof v === "string" && v.trim() && v.trim() !== "-" ? v.trim() : null;

type Source = { version: string; players: HistoryPlayer[] };

async function readPlayers(path: string): Promise<Source> {
  const { DatabaseSync } = await import("node:sqlite");
  const sqlite = new DatabaseSync(path, { readOnly: true });
  const all = (sql: string) => sqlite.prepare(sql).all() as Row[];
  const has = (table: string) =>
    all(`select name from sqlite_master where type = 'table' and name = '${table}'`).length > 0;
  const columns = new Set(all("pragma table_info(players)").map((c) => String(c.name)));

  const version = has("about")
    ? String(all("select value from about where name = 'version'")[0]?.value ?? "unknown")
    : "unknown";

  const byPlayer = (sql: string) => new Map(all(sql).map((r) => [num(r.player_id), r]));
  const played = byPlayer(`
    select x.player_id, count(*) matches, count(distinct m.tournament_id) seasons
    from match_players x join matches m on m.id = x.match_id group by x.player_id`);
  const batting = byPlayer(`
    select player_id, sum(runs) runs, count(*) innings, sum(balls) balls, sum(fours) fours,
           sum(sixes) sixes from batting group by player_id`);
  const best = byPlayer(`
    select player_id, runs, is_out from (
      select player_id, runs, is_out,
             row_number() over (partition by player_id order by runs desc, is_out) n
      from batting) where n = 1`);
  const bowling = byPlayer(`
    select player_id, sum(wickets) wickets, sum(balls) balls, sum(runs) runs
    from bowling group by player_id`);
  const fielding = byPlayer(`
    select fielder_id player_id, sum(kind like 'caught%') catches,
           sum(kind like 'run out%') run_outs, sum(kind = 'stumped') stumpings
    from fielding where fielder_id is not null group by fielder_id`);
  const titles = byPlayer(`
    select x.player_id, count(distinct t.id) titles
    from tournaments t join matches m on m.tournament_id = t.id
    join match_players x on x.match_id = m.id and x.team_id = t.champion_team_id
    group by x.player_id`);
  const awards = byPlayer(`
    select player_of_match_id player_id, count(*) n from matches
    where player_of_match_id is not null group by player_of_match_id`);

  const rows = all(`
    select p.id, p.name, p.also_seen_as, p.batting_hand, p.bowling_style, p.work_email,
           ${columns.has("email_confirmed") ? "p.email_confirmed" : "0"} email_confirmed, s.rating
    from players p join ratings s on s.player_id = p.id order by p.id`);
  sqlite.close();

  const players = rows.map((r): HistoryPlayer => {
    const id = num(r.id);
    const bat = batting.get(id);
    const top = best.get(id);
    const bowl = bowling.get(id);
    const field = fielding.get(id);
    const email = text(r.work_email)?.toLowerCase() ?? null;
    return {
      id,
      name: String(r.name).trim(),
      alsoCalled: (text(r.also_seen_as) ?? "").split(", ").filter(Boolean),
      email,
      emailConfirmed: email !== null && num(r.email_confirmed) === 1,
      rating: num(r.rating),
      matches: num(played.get(id)?.matches),
      seasons: num(played.get(id)?.seasons),
      runs: num(bat?.runs),
      innings: num(bat?.innings),
      ballsFaced: num(bat?.balls),
      highest: top ? num(top.runs) : null,
      highestNotOut: top ? num(top.is_out) === 0 : false,
      fours: num(bat?.fours),
      sixes: num(bat?.sixes),
      wickets: num(bowl?.wickets),
      ballsBowled: num(bowl?.balls),
      runsConceded: num(bowl?.runs),
      catches: num(field?.catches),
      runOuts: num(field?.run_outs),
      stumpings: num(field?.stumpings),
      titles: num(titles.get(id)?.titles),
      playerOfMatch: num(awards.get(id)?.n),
      battingHand: text(r.batting_hand),
      bowlingStyle: text(r.bowling_style),
    };
  });
  return { version, players };
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const exportTo = args.includes("--export") ? args[args.indexOf("--export") + 1] : undefined;
  const path = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--export");

  let source: Source;
  if (args.includes("--from-env")) {
    const packed = process.env.CRICKET_HISTORY?.trim();
    if (!packed) {
      console.log("Cricket history: no CRICKET_HISTORY variable, nothing to import.");
      return;
    }
    source = JSON.parse(gunzipSync(Buffer.from(packed, "base64")).toString("utf8")) as Source;
  } else if (path) {
    source = await readPlayers(path);
  } else {
    throw new Error("Give the path to the cricket history .db file, or --from-env.");
  }
  const { version, players } = source;
  const problems = importProblems(players);
  if (problems.length) {
    console.error(`Not imported. ${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
    process.exitCode = 1;
    return;
  }

  if (exportTo) {
    writeFileSync(exportTo, gzipSync(JSON.stringify(source)).toString("base64"));
    console.log(`Exported ${players.length} players (version ${version}) to ${exportTo}.`);
    return;
  }

  const people = await db.person.findMany({
    select: { id: true, email: true, emailAliases: true },
  });
  const existing = await db.cricketPlayer.findMany({ select: { id: true, personId: true } });
  const kept = new Map(existing.filter((e) => e.personId).map((e) => [e.id, e.personId!]));
  const found = linkPeople(players, people);
  // A link that's already there (an admin may have fixed it) wins over an email match.
  const keptPeople = new Set(kept.values());
  const links = new Map(kept);
  for (const [id, personId] of found) {
    if (!links.has(id) && !keptPeople.has(personId)) links.set(id, personId);
  }

  const linked = players.filter((p) => links.has(p.id));
  console.log(`Cricket history: version ${version}`);
  console.log(
    `Players: ${players.length}, with an email: ${players.filter((p) => p.email).length}`,
  );
  console.log(
    `Linked to a person: ${linked.length} (${linked.filter((p) => p.emailConfirmed).length} by a confirmed email)`,
  );
  console.log(`Unlinked people in the app: ${people.length - new Set(links.values()).size}`);
  if (!apply) {
    console.log("Dry run. Nothing written. Add --apply to write.");
    return;
  }

  await db.$transaction(async (tx) => {
    await tx.cricketPlayer.deleteMany({ where: { id: { notIn: players.map((p) => p.id) } } });
    // Clear links and emails first so they can move from one row to another without a clash.
    await tx.cricketPlayer.updateMany({ data: { personId: null, email: null } });
    for (const p of players) {
      const data = {
        ...p,
        personId: links.get(p.id) ?? null,
        sourceVersion: version,
        importedAt: new Date(),
      };
      await tx.cricketPlayer.upsert({ where: { id: p.id }, create: data, update: data });
    }
  });
  const count = await db.cricketPlayer.count();
  console.log(`Written: ${count} players.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
