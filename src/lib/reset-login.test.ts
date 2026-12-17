import { describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { findLogins, isSameMailbox, PeopleError, resetLogin, resetLoginPlan } from "./people";

describe("isSameMailbox", () => {
  it("matches the address and +tag copies of it", () => {
    expect(isSameMailbox("ankush.sharma@techholding.co", "ankush.sharma@techholding.co")).toBe(
      true,
    );
    expect(isSameMailbox("ankush.sharma@techholding.co", "Ankush.Sharma+1@techholding.co")).toBe(
      true,
    );
    expect(isSameMailbox("ankush.sharma@techholding.co", "ankush.sharma+new@techholding.co")).toBe(
      true,
    );
  });
  it("doesn't match other people or other domains", () => {
    expect(isSameMailbox("ankush.sharma@techholding.co", "ankush.sharmax@techholding.co")).toBe(
      false,
    );
    expect(isSameMailbox("ankush.sharma@techholding.co", "ankush.sharma+@techholding.co")).toBe(
      false,
    );
    expect(isSameMailbox("ankush.sharma@techholding.co", "ankush.sharma+1@gmail.com")).toBe(false);
    expect(isSameMailbox("ankush@techholding.co", "ankush.sharma@techholding.co")).toBe(false);
  });
});

const person = { id: "p1", email: "ankush.sharma@techholding.co", isAdmin: false };
const two = [
  { email: "ankush.sharma@techholding.co" },
  { email: "ankush.sharma+1@techholding.co" },
];

describe("resetLoginPlan", () => {
  it("names every login it removes and who can sign up again", () => {
    const plan = resetLoginPlan({ person, logins: two, actorId: "admin" });
    expect(plan).toEqual({
      text: "Removes their 2 logins, ankush.sharma@techholding.co and ankush.sharma+1@techholding.co, and signs them out everywhere. Their name, games and results stay. They can sign up again with ankush.sharma@techholding.co and a new password.",
    });
  });
  it("refuses your own login, admins, nobody to reset and non-work emails", () => {
    expect(resetLoginPlan({ person, logins: two, actorId: "p1" })).toHaveProperty("error");
    expect(
      resetLoginPlan({ person: { ...person, isAdmin: true }, logins: two, actorId: "a" }),
    ).toHaveProperty("error");
    expect(resetLoginPlan({ person, logins: [], actorId: "a" })).toHaveProperty("error");
    expect(
      resetLoginPlan({
        person: { ...person, email: "ankush@gmail.com" },
        logins: two,
        actorId: "a",
      }),
    ).toHaveProperty("error");
  });
});

function fakeTx(users: { id: string; email: string }[], isAdmin = false) {
  const deleted: string[] = [];
  const tx = {
    person: { findUnique: async () => ({ ...person, isAdmin }) },
    user: {
      // Loose like the database query; findLogins filters to the exact mailbox.
      findMany: async () => users,
      deleteMany: async ({ where }: { where: { id: { in: string[] } } }) => {
        deleted.push(...where.id.in);
        return { count: where.id.in.length };
      },
    },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, deleted };
}

describe("resetLogin", () => {
  const users = [
    { id: "u1", email: "ankush.sharma@techholding.co" },
    { id: "u2", email: "ankush.sharma+1@techholding.co" },
    { id: "u3", email: "ankush.sharmax+1@techholding.co" },
  ];
  it("removes the person's own and +tag logins only", async () => {
    const { tx, deleted } = fakeTx(users);
    expect(await findLogins(tx, person.email)).toHaveLength(2);
    expect(await resetLogin(tx, "p1", "admin")).toEqual([
      "ankush.sharma@techholding.co",
      "ankush.sharma+1@techholding.co",
    ]);
    expect(deleted).toEqual(["u1", "u2"]);
  });
  it("leaves an admin's login alone", async () => {
    const { tx, deleted } = fakeTx(users, true);
    await expect(resetLogin(tx, "p1", "other")).rejects.toBeInstanceOf(PeopleError);
    expect(deleted).toEqual([]);
  });
});
