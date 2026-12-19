"use server";

import { revalidatePath } from "next/cache";

/**
 * Drop every page that Next.js kept in this browser tab.
 *
 * A server action that revalidates any path clears visited and prefetched
 * pages, and also where each address leads. `router.refresh()` is not enough
 * after signing out: a home page prefetched earlier would still lead to the
 * journal.
 */
export async function clearPageCacheAction() {
  revalidatePath("/");
}
