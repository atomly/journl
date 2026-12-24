"use client";
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import { useIsHydrated } from "~/components/auth/use-is-hydrated";
import { useAccountTRPC } from "~/trpc/react";
import { useWorkspaceId } from "./navigation";
import type { listWorkspaces } from "./server";

type Workspaces = Awaited<ReturnType<typeof listWorkspaces>>;

/** The list that came with the page, so the shell can name the workspace at once. */
export const LoadedWorkspaces = createContext<Workspaces>([]);

export function useWorkspaces() {
  const trpc = useAccountTRPC();
  const id = useWorkspaceId();
  const loaded = useContext(LoadedWorkspaces);
  const { data } = useQuery({
    ...trpc.workspace.list.queryOptions(),
    initialData: loaded,
  });
  // A late Suspense boundary can hydrate after the list changed. Its first
  // render still has to match the markup from the server.
  const list = useIsHydrated() ? data : loaded;
  return {
    active: id
      ? list.find((item) => item.id === id)
      : list.reduce(
          (a, b) =>
            (a?.lastUsedAt?.getTime() ?? 0) >= (b.lastUsedAt?.getTime() ?? 0)
              ? a
              : b,
          list[0],
        ),
    list,
  };
}

/** What to call the top of the page tree. It has no folder of its own to name. */
export function useTopLevelName() {
  return useWorkspaces().active?.name ?? "Top level";
}
