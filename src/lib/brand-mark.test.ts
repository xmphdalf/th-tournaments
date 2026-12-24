import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { GLYPH_PATH, GLYPH_VIEWBOX, MARK_PATH, MARK_VIEWBOX, markSvg } from "./brand-mark";
import { GET as icon } from "../app/brand/mark.svg/route";

afterEach(() => vi.unstubAllEnvs());

describe("the built-in Versus mark", () => {
  it("is a rounded square with the two sides and the line cut out", () => {
    expect(MARK_VIEWBOX).toBe("0 0 140 140");
    // The square, then the filled side (r 18 at x 44), the line, and the ring (r 19 and r 13 at x 96).
    expect(MARK_PATH.startsWith("M32 0H108")).toBe(true);
    expect(MARK_PATH).toContain("M26 70a18 18 0 1 0 36 0");
    expect(MARK_PATH).toContain("M62 67H77V73H62Z");
    expect(MARK_PATH).toContain("M77 70a19 19 0 1 0 38 0");
    expect(MARK_PATH).toContain("M83 70a13 13 0 1 0 26 0");
    expect(MARK_PATH.match(/Z/g)).toHaveLength(5);
  });

  it("has a watermark version: the two sides and the line, without the square", () => {
    expect(GLYPH_PATH).not.toContain("M32 0H108");
    expect(MARK_PATH.endsWith(GLYPH_PATH)).toBe(true);
    // The box fits the drawing exactly: filled side from x 26, ring to x 115, both 38 tall at y 70.
    const [x, y, w, h] = GLYPH_VIEWBOX.split(" ").map(Number);
    expect([x, x! + w!, y, y! + h!]).toEqual([26, 115, 51, 89]);
  });

  it("draws in any one colour", () => {
    const svg = markSvg("#0a7d4f", 48);
    expect(svg).toContain('fill="#0a7d4f"');
    expect(svg).toContain('width="48" height="48"');
    expect(svg).toContain('fill-rule="evenodd"');
  });

  it("gives the browser tab icon in the installation's brand colour", async () => {
    vi.stubEnv("APP_BRAND_COLOR", "#0a7d4f");
    const res = icon();
    expect(res.headers.get("content-type")).toBe("image/svg+xml");
    expect(await res.text()).toContain('fill="#0a7d4f"');
    vi.stubEnv("APP_BRAND_COLOR", "");
    expect(await icon().text()).toContain('fill="#2b59c3"');
  });

  it("is the same drawing in the static logo file", () => {
    expect(readFileSync("public/logo.svg", "utf8")).toContain(`d="${MARK_PATH}"`);
  });
});
