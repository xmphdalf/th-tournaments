import { describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import {
  AddScorerInput,
  addScorer,
  aliasesAfter,
  EditPersonInput,
  PeopleError,
  updatePerson,
} from "./people";

type Row = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isScorer: boolean;
  emailAliases?: string[];
};

function fakeTx(rows: Row[]) {
  const tx = {
    person: {
      findUnique: async ({ where }: { where: { id?: string; email?: string } }) =>
        rows
          .filter((r) => (where.id ? r.id === where.id : r.email === where.email))
          .map((r) => ({ ...r, emailAliases: r.emailAliases ?? [] }))[0] ?? null,
      findFirst: async ({ where }: { where: { email: string; id: { not: string } } }) =>
        rows.find((r) => r.email === where.email && r.id !== where.id.not) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) =>
        Object.assign(
          rows.find((r) => r.id === where.id)!,
          data,
        ),
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { email: string };
        create: Omit<Row, "id" | "phone">;
        update: Partial<Row>;
      }) => {
        const found = rows.find((r) => r.email === where.email);
        if (found) return Object.assign(found, update);
        const row = { id: `p${rows.length + 1}`, phone: null, ...create };
        rows.push(row);
        return row;
      },
    },
  };
  return tx as unknown as Prisma.TransactionClient;
}

describe("Add a scorer", () => {
  it("needs a work email and lower-cases it", () => {
    expect(AddScorerInput.parse({ name: " Ritu ", email: "Ritu@TechHolding.co" })).toEqual({
      name: "Ritu",
      email: "ritu@techholding.co",
    });
    expect(AddScorerInput.safeParse({ name: "R", email: "r@gmail.com" }).success).toBe(false);
    expect(AddScorerInput.safeParse({ name: "", email: "r@techholding.co" }).success).toBe(false);
  });

  it("creates a scorer, or makes an existing person one without renaming them", async () => {
    const rows: Row[] = [
      { id: "p1", name: "Neha Joshi", email: "neha@techholding.co", phone: "9", isScorer: false },
    ];
    const tx = fakeTx(rows);
    expect(await addScorer(tx, { name: "Neha J", email: "neha@techholding.co" })).toBe("p1");
    expect(rows[0]).toMatchObject({ name: "Neha Joshi", isScorer: true });
    await addScorer(tx, { name: "Ritu Kapoor", email: "ritu@techholding.co" });
    expect(rows[1]).toMatchObject({ name: "Ritu Kapoor", isScorer: true });
  });
});

describe("old emails", () => {
  it("keeps the old email, never the current one, without repeats", () => {
    expect(aliasesAfter([], "a@gmail.com", "a@techholding.co")).toEqual(["a@gmail.com"]);
    expect(aliasesAfter(["a@gmail.com"], "a@techholding.co", "a@gmail.com")).toEqual([
      "a@techholding.co",
    ]);
    expect(aliasesAfter(["x@y.z"], "a@b.c", "a@b.c")).toEqual(["x@y.z"]);
  });
});

describe("Edit a person", () => {
  const input = (over: object) =>
    EditPersonInput.parse({
      id: "p2",
      name: "Harsh Patel",
      email: "harsh.patel@techholding.co",
      phone: "",
      scorer: false,
      ...over,
    });

  it("fixes an email and clears an empty phone", async () => {
    const rows: Row[] = [
      { id: "p2", name: "Harsh", email: "harsh.p@gmail.com", phone: "98", isScorer: false },
    ];
    await updatePerson(fakeTx(rows), input({ scorer: true }));
    expect(rows[0]).toEqual({
      id: "p2",
      name: "Harsh Patel",
      email: "harsh.patel@techholding.co",
      phone: null,
      isScorer: true,
      emailAliases: ["harsh.p@gmail.com"],
    });
  });

  it("refuses an email someone else has", async () => {
    const rows: Row[] = [
      {
        id: "p1",
        name: "Aarav",
        email: "harsh.patel@techholding.co",
        phone: null,
        isScorer: false,
      },
      { id: "p2", name: "Harsh", email: "harsh.p@gmail.com", phone: null, isScorer: false },
    ];
    await expect(updatePerson(fakeTx(rows), input({}))).rejects.toThrow(PeopleError);
    expect(rows[1]!.email).toBe("harsh.p@gmail.com");
  });
});
