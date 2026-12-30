"use client";

import { cn } from "@acme/ui/utils";
import { useParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useNavigationSidebar } from "~/app/(app)/@appSidebar/_components/app-sidebar-provider";
import { useIsHydrated } from "~/components/auth/use-is-hydrated";
import { useIsTreeDragging } from "~/components/tree-drag";
import { CrumbSeparator } from "~/components/ui/crumb-separator";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { useWorkspaces } from "./use-workspaces";
import { useSidebarWorkspace } from "./workspace-drag";
import {
  WorkspaceCrumb,
  WorkspaceHeading,
  WorkspaceMenu,
  WorkspaceMenuButton,
} from "./workspace-menus";
import { useWorkspaceSwitcher } from "./workspace-provider";
import {
  NewWorkspaceButton,
  WorkspaceStrip,
  WorkspaceTabs,
} from "./workspace-tabs";

export function SidebarWorkspaceHeading() {
  const { items, select, show } = useWorkspaceSwitcher();
  // Unlike the tabs, the heading waits for the content that it describes.
  const { active } = useWorkspaces();
  if (!active) return null;
  return (
    <WorkspaceHeading
      items={items}
      current={active}
      onCreate={() => show({ kind: "create" })}
      onDelete={(item) => show({ item, kind: "delete" })}
      onEdit={(item) => show({ item, kind: "edit" })}
      onSelect={select}
    />
  );
}

export function SidebarWorkspaceTabs() {
  const { items, current, dialog, preload, reorder, select, show } =
    useWorkspaceSwitcher();
  const { opening, visiting } = useSidebarWorkspace();
  return (
    <>
      <WorkspaceTabs>
        <WorkspaceStrip
          items={items}
          currentId={visiting ?? current?.id}
          receiving={useIsTreeDragging()}
          openingId={opening}
          onIntent={preload}
          onReorder={reorder}
          onSelect={select}
        />
        <NewWorkspaceButton onClick={() => show({ kind: "create" })} />
      </WorkspaceTabs>
      {dialog}
    </>
  );
}

/** Names the workspace in the header, and switches it while the sidebar can't. */
export function HeaderWorkspace() {
  const { items, select, show } = useWorkspaceSwitcher();
  const { active } = useWorkspaces();
  const { state } = useNavigationSidebar();
  const mobile = useIsMobile();
  const hydrated = useIsHydrated();
  // Account and billing belong to no workspace.
  const { workspaceId } = useParams<{ workspaceId?: string }>();
  if (!workspaceId || !active) return null;
  const open = state === "expanded";
  if (!hydrated)
    // The menu takes more room than the name. The server doesn't know the
    // width, so CSS picks the one that stays.
    return (
      <>
        <WorkspaceMenuButton
          item={active}
          className={cn(open && "min-[1101px]:hidden")}
        />
        {open && (
          <WorkspaceCrumb item={active} className="max-[1101px]:hidden" />
        )}
        <CrumbSeparator />
      </>
    );
  return (
    <>
      {mobile || !open ? (
        <WorkspaceMenu
          items={items}
          current={active}
          onCreate={() => show({ kind: "create" })}
          onEdit={(item) => show({ item, kind: "edit" })}
          onSelect={select}
        />
      ) : (
        <WorkspaceCrumb item={active} />
      )}
      <CrumbSeparator />
    </>
  );
}

/**
 * Slide an element in from the side of the workspace that just opened.
 *
 * @param from - Compare with this workspace when the element first shows.
 * @param quiet - The sidebar already shows what is opening.
 */
export function useWorkspaceSlide<T extends HTMLElement>({
  from: initial,
  quiet = false,
}: {
  from?: string;
  quiet?: boolean;
} = {}) {
  const ref = useRef<T>(null);
  const id = useWorkspaceId();
  const { list } = useWorkspaces();
  const order = useRef<string[]>([]);
  useEffect(() => {
    order.current = list.map((item) => item.id);
  }, [list]);
  const previous = useRef(initial ?? id);
  useLayoutEffect(() => {
    const from = previous.current;
    if (id) previous.current = id;
    if (!id || !from || id === from || quiet) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const back = order.current.indexOf(id) < order.current.indexOf(from);
    ref.current?.animate(
      [
        { opacity: 0, transform: `translateX(${back ? -18 : 18}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }, [id, quiet]);
  return ref;
}
