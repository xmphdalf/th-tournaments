import { afterEach, describe, expect, it } from "vitest";
import { entryName, firstName, setNameContext } from "./names";

afterEach(() => setNameContext([]));

describe("shared first names (10 Dec)", () => {
  it("adds the surname's initial when two people share a first name", () => {
    setNameContext([
      "Raj Navadiya",
      "Raj Lakhani",
      "Tushar Ramoliya",
      "Priyank Pareshbhai Soni",
      "Priyank Kotak",
    ]);
    expect(firstName("Raj Navadiya")).toBe("Raj N.");
    expect(firstName("Raj Lakhani")).toBe("Raj L.");
    expect(firstName("Tushar Ramoliya")).toBe("Tushar");
    expect(firstName("Priyank Pareshbhai Soni")).toBe("Priyank S.");
    expect(firstName("priyank  kotak")).toBe("Priyank K.");
  });
  it("uses the whole surname when the initials clash too", () => {
    setNameContext(["Rutvik Rana", "Rutvik Rathod"]);
    expect(firstName("Rutvik Rana")).toBe("Rutvik Rana");
    expect(firstName("Rutvik Rathod")).toBe("Rutvik Rathod");
  });
  it("names pairs the same way", () => {
    setNameContext(["Raj Navadiya", "Raj Lakhani", "Kishan Zalavadia"]);
    const e = {
      id: "e",
      members: [{ person: { name: "Raj Lakhani" } }, { person: { name: "Kishan Zalavadia" } }],
    };
    expect(entryName(e)).toBe("Raj L. & Kishan");
  });
  it("is plain first names with no context", () => {
    expect(firstName("Raj Navadiya")).toBe("Raj");
  });
});
