"use client";

import type { ReactNode } from "react";
import { WorkspaceTRPCProvider } from "~/trpc/react";
import { ShownWorkspace } from "./navigation";

/** Shows its children for a workspace, whichever one the address names. */
export function WorkspaceScope({
  children,
  id,
}: {
  children: ReactNode;
  id: string;
}) {
  return (
    <ShownWorkspace value={id}>
      <WorkspaceTRPCProvider workspaceId={id}>{children}</WorkspaceTRPCProvider>
    </ShownWorkspace>
  );
}
