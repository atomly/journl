"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useMemo } from "react";
import { withinWorkspace, workspaceIdFromPath, workspacePath } from "./paths";

export { linkPrefetch, switchWorkspacePath, workspacePath } from "./paths";

/** Set where another workspace is shown than the one in the address. */
export const ShownWorkspace = createContext<string | undefined>(undefined);

export function useWorkspaceId() {
  const open = workspaceIdFromPath(usePathname());
  return useContext(ShownWorkspace) ?? open;
}

/** Empty where the workspace on show is not the one with the open page. */
export function useWorkspacePathname() {
  const pathname = usePathname();
  const shown = useContext(ShownWorkspace);
  return shown && shown !== workspaceIdFromPath(pathname)
    ? ""
    : withinWorkspace(pathname);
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
