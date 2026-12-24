/**
 * Keeps the shared-first-name list (src/components/admin/names.ts) up to date, so every screen
 * shows "Sam N." and "Sam L." instead of two "Sam"s. Reads all People at most every 30 s.
 */
import { setNameContext } from "@/components/admin/names";
import { db } from "@/lib/db";

let loadedAt = 0;
let loading: Promise<void> | null = null;

export async function refreshNameContext(now = Date.now()): Promise<void> {
  if (now - loadedAt < 30_000) return;
  loading ??= db.person
    .findMany({ select: { name: true } })
    .then((rows) => {
      setNameContext(rows.map((r) => r.name));
      loadedAt = Date.now();
    })
    .finally(() => {
      loading = null;
    });
  await loading;
}
