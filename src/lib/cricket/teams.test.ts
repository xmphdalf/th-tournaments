import { describe, expect, it } from "vitest";
import { defaultTeams, teamsProblem } from "./teams";

describe("cricket teams", () => {
  it("starts with numbered teams, at least two", () => {
    expect(defaultTeams(3).map((t) => t.name)).toEqual(["Team 1", "Team 2", "Team 3"]);
    expect(defaultTeams(0)).toHaveLength(2);
  });

  it("needs two named, different teams of two or more, nobody twice", () => {
    const ok = [
      { name: "Lions", members: ["a", "b"] },
      { name: "Tigers", members: ["c", "d", "e"] },
    ];
    expect(teamsProblem(ok)).toBe(null);
    expect(teamsProblem(ok.slice(0, 1))).toBe("Make at least 2 teams.");
    expect(teamsProblem([{ ...ok[0]!, name: " " }, ok[1]!])).toBe("Give every team a name.");
    expect(teamsProblem([ok[0]!, { ...ok[1]!, name: "lions" }])).toBe(
      "Two teams are called lions.",
    );
    expect(teamsProblem([ok[0]!, { ...ok[1]!, members: ["c"] }])).toBe(
      "Tigers needs at least 2 players.",
    );
    expect(teamsProblem([ok[0]!, { ...ok[1]!, members: ["a", "c"] }])).toBe(
      "Someone is in two teams.",
    );
    expect(teamsProblem([ok[0]!, { ...ok[1]!, name: "x".repeat(41) }])).toMatch(/40 letters/);
  });
});
