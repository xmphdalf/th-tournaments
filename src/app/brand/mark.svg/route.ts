import { brandColors } from "@/lib/config";
import { markSvg } from "@/lib/brand-mark";

/** The built-in mark in this installation's brand colour: the browser tab icon. */
export function GET() {
  return new Response(markSvg(brandColors().brand), {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=3600" },
  });
}
