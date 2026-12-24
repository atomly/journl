"use client";

import { createContext, type ReactNode, useContext } from "react";
import { WorkspaceTRPCProvider } from "~/trpc/react";

const WorkspaceId = createContext<string | null>(null);

/**
 * The workspace that this part of the screen shows.
 *
 * It is not always the one in the address. Account pages have none, and the
 * sidebar can show another workspace while something is dragged there.
 */
export function useWorkspaceId() {
  const id = useContext(WorkspaceId);
  if (!id) throw new Error("useWorkspaceId needs a WorkspaceScope");
  return id;
}

/** Everything inside of it links to, and loads from, one workspace. */
export function WorkspaceScope({
  children,
  id,
}: {
  children: ReactNode;
  id: string;
}) {
  return (
    <WorkspaceId value={id}>
      <WorkspaceTRPCProvider workspaceId={id}>{children}</WorkspaceTRPCProvider>
    </WorkspaceId>
  );
}
