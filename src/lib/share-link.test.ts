import { describe, expect, it } from "vitest";
import { changeShareLink, isShareCode, newShareCode } from "./share-link";

/** A one-tournament stand-in for the Prisma client. */
function fakeDb(shareCode: string | null) {
  const row = { shareCode };
  return {
    row,
    tournament: {
      findUniqueOrThrow: async () => ({ ...row }),
      update: async ({ data }: { data: { shareCode: string | null } }) => {
        row.shareCode = data.shareCode;
        return row;
      },
    },
  };
}

describe("view-only link", () => {
  it("makes long, URL-safe codes that differ every time", () => {
    const a = newShareCode();
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(isShareCode(a)).toBe(true);
    expect(newShareCode()).not.toBe(a);
  });

  it("refuses anything that isn't a code", () => {
    expect(isShareCode("short")).toBe(false);
    expect(isShareCode("../../etc/passwd-aaaaaaaaaaaaaaaa")).toBe(false);
    expect(isShareCode("a".repeat(65))).toBe(false);
  });

  it("turning on keeps a code that's already there", async () => {
    const db = fakeDb("existing-code-existing-code-123");
    // @ts-expect-error a stand-in with only what changeShareLink uses
    expect(await changeShareLink(db, "t", "on")).toBe("existing-code-existing-code-123");
  });

  it("turning on makes a code when there's none", async () => {
    const db = fakeDb(null);
    // @ts-expect-error a stand-in
    const code = await changeShareLink(db, "t", "on");
    expect(code && isShareCode(code)).toBe(true);
    expect(db.row.shareCode).toBe(code);
  });

  it("a new link replaces the old one, and off clears it", async () => {
    const db = fakeDb("existing-code-existing-code-123");
    // @ts-expect-error a stand-in
    const code = await changeShareLink(db, "t", "new");
    expect(code).not.toBe("existing-code-existing-code-123");
    // @ts-expect-error a stand-in
    expect(await changeShareLink(db, "t", "off")).toBeNull();
    expect(db.row.shareCode).toBeNull();
  });
});
