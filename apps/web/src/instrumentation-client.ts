import type { RouterTransitionType } from "next";
import { linkFollowed } from "~/lib/same-page-links";

/**
 * Next.js calls this for every link and every `router.push`, so a new link
 * needs nothing of its own. Going back is not following a link.
 */
export function onRouterTransitionStart(
  url: string,
  navigationType: RouterTransitionType,
) {
  if (navigationType !== "traverse") linkFollowed(url);
}
