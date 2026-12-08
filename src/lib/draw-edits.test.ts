import { describe, expect, it } from "vitest";
import { planSwap, whyNotDelete, whyNotRedo, type DrawMatch } from "./draw-edits";

const m = (
  id: string,
  a: string | null,
  b: string | null,
  more: Partial<DrawMatch> = {},
): DrawMatch => ({
  id,
  stage: "GROUP",
  status: "UPCOMING",
  label: "Group A",
  entryAId: a,
  entryBId: b,
  nextMatchId: null,
  fed: false,
  added: false,
  noShowAt: null,
  ...more,
});

describe("planSwap", () => {
  it("trades two entries in every match of the stage not started", () => {
    const ms = [m("1", "x", "p"), m("2", "x", "q"), m("3", "y", "r"), m("4", "p", "q")];
    expect(planSwap(ms, "GROUP", "x", "y")).toEqual({
      changes: [
        { id: "1", entryAId: "y", entryBId: "p" },
        { id: "2", entryAId: "y", entryBId: "q" },
        { id: "3", entryAId: "x", entryBId: "r" },
      ],
    });
  });

  it("is refused once either has played in that stage", () => {
    const ms = [m("1", "x", "p", { status: "DONE" }), m("2", "y", "q")];
    expect(planSwap(ms, "GROUP", "x", "y")).toHaveProperty("error");
  });

  it("leaves added matches and the other stage alone", () => {
    const ms = [
      m("1", "x", "p", { stage: "KNOCKOUT", label: "QF 1" }),
      m("2", "y", "q", { stage: "KNOCKOUT", label: "QF 2" }),
      m("3", "x", "y", { added: true, label: "Friendly" }),
    ];
    const plan = planSwap(ms, "KNOCKOUT", "x", "y");
    expect(plan).toEqual({
      changes: [
        { id: "1", entryAId: "y", entryBId: "p" },
        { id: "2", entryAId: "x", entryBId: "q" },
      ],
    });
  });

  it("refuses with an open no-show, or when nothing would change", () => {
    expect(
      planSwap([m("1", "x", "p", { noShowAt: new Date() })], "GROUP", "x", "y"),
    ).toHaveProperty("error");
    expect(planSwap([m("1", "p", "q")], "GROUP", "x", "y")).toHaveProperty("error");
    expect(planSwap([m("1", "x", "p")], "GROUP", "x", "x")).toHaveProperty("error");
  });
});

describe("whyNotDelete / whyNotRedo", () => {
  it("deletes only matches not started, outside a bracket", () => {
    expect(whyNotDelete(m("1", "a", "b"))).toBeNull();
    expect(whyNotDelete(m("1", "a", "b", { status: "LIVE" }))).not.toBeNull();
    expect(whyNotDelete(m("1", "a", "b", { stage: "KNOCKOUT" }))).not.toBeNull();
    expect(whyNotDelete(m("1", "a", "b", { stage: "GROUP", nextMatchId: "f" }))).not.toBeNull();
    expect(whyNotDelete(m("1", "a", "b", { added: true }))).toBeNull();
  });
  it("redoes the draw only while nothing has been played", () => {
    expect(whyNotRedo([{ status: "UPCOMING" }, { status: "WAITING" }])).toBeNull();
    expect(whyNotRedo([{ status: "UPCOMING" }, { status: "WALKOVER" }])).toMatch(/1 match/);
  });
});
