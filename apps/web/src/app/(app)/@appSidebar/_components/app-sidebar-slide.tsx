"use client";

import { cn } from "@acme/ui/utils";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { SidebarContent } from "~/components/ui/sidebar";
import { useWorkspaceId } from "~/workspaces/navigation";
import { useSidebarWorkspace } from "~/workspaces/workspace-drag";
import { useWorkspaceSlide } from "~/workspaces/workspace-navigation";
import { WorkspaceScope } from "~/workspaces/workspace-scope";

const className =
  "journl-navigation-workspace flex flex-1 flex-col gap-0 overflow-x-clip";

function Visit({ children, from }: { children: ReactNode; from: string }) {
  const ref = useWorkspaceSlide<HTMLDivElement>({ from });
  return (
    <SidebarContent ref={ref} className={className}>
      {children}
    </SidebarContent>
  );
}

/**
 * Everything in the sidebar that belongs to a workspace.
 *
 * Usually that is the open one. During a drag it can be another, and the open
 * one stays underneath as it was: the drag started there, and it is what a
 * cancelled drag returns to.
 */
export function AppSidebarSlide({ children }: { children: ReactNode }) {
  const { arriving, visiting } = useSidebarWorkspace();
  const openId = useWorkspaceId();
  const ref = useWorkspaceSlide<HTMLDivElement>({ quiet: arriving });
  const before = useRef(0);
  useLayoutEffect(() => {
    // Phones scroll the whole sidebar, not only the tree.
    const body = ref.current?.closest("[data-shell-navigation-body]");
    if (!visiting || !body) return;
    before.current = body.scrollTop;
    body.scrollTop = 0;
    return () => {
      body.scrollTop = before.current;
    };
  }, [visiting, ref]);
  return (
    <>
      <SidebarContent ref={ref} className={cn(className, visiting && "hidden")}>
        {children}
      </SidebarContent>
      {visiting && (
        <WorkspaceScope key={visiting} id={visiting}>
          <Visit from={openId}>{children}</Visit>
        </WorkspaceScope>
      )}
    </>
  );
}
