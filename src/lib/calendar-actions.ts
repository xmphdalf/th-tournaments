"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/permissions";
import { resetFeedKey } from "./calendar-feed";

/** "Reset link": a new private key, so an old shared link stops working. Their own feed only. */
export async function resetCalendarLink(): Promise<{ error?: string } | undefined> {
  const viewer = await getViewer();
  if (!viewer?.personId)
    return { error: "Sign in with a work account that is on the people list." };
  await resetFeedKey(viewer.personId);
  revalidatePath("/calendar");
}
