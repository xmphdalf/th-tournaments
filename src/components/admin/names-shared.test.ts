import { afterEach, describe, expect, it } from "vitest";
import { entryName, firstName, setNameContext } from "./names";

afterEach(() => setNameContext([]));

describe("shared first names (10 Dec)", () => {
  it("adds the surname's initial when two people share a first name", () => {
    setNameContext(["Sam Norwood", "Sam Lowe", "Ava Reyes", "Leo Martin Stone", "Leo Kent"]);
    expect(firstName("Sam Norwood")).toBe("Sam N.");
    expect(firstName("Sam Lowe")).toBe("Sam L.");
    expect(firstName("Ava Reyes")).toBe("Ava");
    expect(firstName("Leo Martin Stone")).toBe("Leo S.");
    expect(firstName("leo  kent")).toBe("Leo K.");
  });
  it("uses the whole surname when the initials clash too", () => {
    setNameContext(["Max Rowe", "Max Reed"]);
    expect(firstName("Max Rowe")).toBe("Max Rowe");
    expect(firstName("Max Reed")).toBe("Max Reed");
  });
  it("names pairs the same way", () => {
    setNameContext(["Sam Norwood", "Sam Lowe", "Ivy Zhou"]);
    const e = {
      id: "e",
      members: [{ person: { name: "Sam Lowe" } }, { person: { name: "Ivy Zhou" } }],
    };
    expect(entryName(e)).toBe("Sam L. & Ivy");
  });
  it("is plain first names with no context", () => {
    expect(firstName("Sam Norwood")).toBe("Sam");
  });
});
