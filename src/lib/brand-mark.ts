/**
 * The built-in logo, "Versus": two sides joined by one line, one filled (playing now) and one
 * outlined, cut out of a rounded square. One colour, so it follows the brand colour. Drawn in a
 * 140×140 box: filled circle at (44, 70) r 18; line from x 62 to 78 at y 70, 6 wide; outlined
 * circle at (96, 70) r 16, 6 wide.
 */

export const MARK_VIEWBOX = "0 0 140 140";

const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/**
 * One path, filled with fill-rule evenodd: the rounded square, then the cut-outs. The outlined
 * circle is its outer edge (r 19) with the inner edge (r 13) inside it, so its middle stays filled.
 * The line runs from the filled circle's edge (x 62) to the ring's outer edge (x 77), so no
 * cut-out overlaps another; its round ends sit inside the circles.
 */
export const MARK_PATH = [
  "M32 0H108A32 32 0 0 1 140 32V108A32 32 0 0 1 108 140H32A32 32 0 0 1 0 108V32A32 32 0 0 1 32 0Z",
  circle(44, 70, 18),
  "M62 67H77V73H62Z",
  circle(96, 70, 19),
  circle(96, 70, 13),
].join("");

/**
 * The two sides and the line on their own, without the square: for a watermark, where the square
 * would show as a pale block. The box fits them exactly (x 26 to 115, y 51 to 89).
 */
export const GLYPH_VIEWBOX = "26 51 89 38";
export const GLYPH_PATH = [
  circle(44, 70, 18),
  "M62 67H77V73H62Z",
  circle(96, 70, 19),
  circle(96, 70, 13),
].join("");

/** The mark as a standalone SVG file in one colour (the favicon). */
export function markSvg(color: string, size = 64): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${MARK_VIEWBOX}"><path fill="${color}" fill-rule="evenodd" d="${MARK_PATH}"/></svg>`;
}
