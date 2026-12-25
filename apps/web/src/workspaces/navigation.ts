"use client";

import { usePathname, useRouter } from "next/navigation";
import { useMemo } from "react";
import { withinWorkspace, workspaceIdFromPath, workspacePath } from "./paths";

export { linkPrefetch, switchWorkspacePath, workspacePath } from "./paths";

export function useWorkspaceId() {
  return workspaceIdFromPath(usePathname());
}

export function useWorkspacePathname() {
  return withinWorkspace(usePathname());
}

/** Keep the originating workspace even if an asynchronous handler completes later. */
export function useWorkspaceRouter() {
  const id = useWorkspaceId();
  const router = useRouter();
  return useMemo<typeof router>(
    () => ({
      ...router,
      prefetch: (href, options) =>
        router.prefetch(workspacePath(href, id), options),
      push: (href, options) => router.push(workspacePath(href, id), options),
      replace: (href, options) =>
        router.replace(workspacePath(href, id), options),
    }),
    [id, router],
  );
}
