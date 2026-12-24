"use client";

import type { ReactNode } from "react";
import { SidebarContent } from "~/components/ui/sidebar";
import { useWorkspaceSlide } from "~/workspaces/workspace-navigation";

/** Everything in the sidebar that belongs to the current workspace. */
export function AppSidebarSlide({ children }: { children: ReactNode }) {
  return (
    <SidebarContent
      ref={useWorkspaceSlide<HTMLDivElement>()}
      className="journl-navigation-workspace flex flex-1 flex-col gap-0 overflow-x-clip"
    >
      {children}
    </SidebarContent>
  );
}
