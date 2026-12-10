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
  isAdmin?: boolean;
  emailAliases?: string[];
};

function fakeTx(rows: Row[], accounts: string[] = []) {
  const tx = {
    $executeRaw: async () => 0,
    user: {
      findUnique: async ({ where }: { where: { email: string } }) =>
        accounts.includes(where.email) ? { id: `u-${where.email}` } : null,
    },
    person: {
      count: async ({ where }: { where: { isAdmin: boolean; id: { not: string } } }) =>
        rows.filter((r) => !!r.isAdmin === where.isAdmin && r.id !== where.id.not).length,
      findUnique: async ({ where }: { where: { id?: string; email?: string } }) =>
        rows
          .filter((r) => (where.id ? r.id === where.id : r.email === where.email))
          .map((r) => ({ ...r, isAdmin: !!r.isAdmin, emailAliases: r.emailAliases ?? [] }))[0] ??
        null,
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
      isAdmin: false,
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

describe("People › Edit: admin on and off (10 Dec)", () => {
  const people = (): Row[] => [
    {
      id: "me",
      name: "Mihir",
      email: "mihir@techholding.co",
      phone: null,
      isScorer: false,
      isAdmin: true,
    },
    {
      id: "k",
      name: "Kaushik",
      email: "kaushik@techholding.co",
      phone: null,
      isScorer: false,
      isAdmin: true,
    },
    {
      id: "n",
      name: "Neha",
      email: "neha@techholding.co",
      phone: null,
      isScorer: true,
      isAdmin: false,
    },
  ];
  const edit = (row: Row, admin?: boolean) =>
    EditPersonInput.parse({
      id: row.id,
      name: row.name,
      email: row.email,
      phone: "",
      scorer: row.isScorer,
      admin,
    });

  it("makes someone with an account an admin", async () => {
    const rows = people();
    await updatePerson(fakeTx(rows, ["neha@techholding.co"]), edit(rows[2]!, true), "me");
    expect(rows[2]!.isAdmin).toBe(true);
  });

  it("refuses to make someone without an account an admin", async () => {
    const rows = people();
    await expect(updatePerson(fakeTx(rows), edit(rows[2]!, true), "me")).rejects.toThrow(
      /sign in once/,
    );
    expect(rows[2]!.isAdmin).toBe(false);
  });

  it("removes another admin's access", async () => {
    const rows = people();
    await updatePerson(fakeTx(rows), edit(rows[1]!, false), "me");
    expect(rows[1]!.isAdmin).toBe(false);
  });

  it("never lets you remove your own admin access", async () => {
    const rows = people();
    await expect(updatePerson(fakeTx(rows), edit(rows[0]!, false), "me")).rejects.toThrow(
      /your own admin/,
    );
    expect(rows[0]!.isAdmin).toBe(true);
  });

  it("always keeps one admin", async () => {
    const rows = people();
    rows[0]!.isAdmin = false; // only Kaushik is an admin; the API caller isn't him
    await expect(updatePerson(fakeTx(rows), edit(rows[1]!, false), "someone")).rejects.toThrow(
      /at least one admin/,
    );
  });

  it("leaves admin alone when the form doesn't send it", async () => {
    const rows = people();
    await updatePerson(fakeTx(rows), edit(rows[1]!), "me");
    expect(rows[1]!.isAdmin).toBe(true);
  });
});
