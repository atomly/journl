"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useNavigationSidebar } from "~/app/(app)/@appSidebar/_components/app-sidebar-provider";
import { useIsHydrated } from "~/components/auth/use-is-hydrated";
import { CrumbSeparator } from "~/components/ui/crumb-separator";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import { useWorkspaceId } from "./navigation";
import { useWorkspaces } from "./use-workspaces";
import { WorkspaceIcon } from "./workspace-icon";
import { WorkspaceHeading, WorkspaceMenu } from "./workspace-menus";
import { useWorkspaceSwitcher } from "./workspace-provider";
import { WorkspaceTabs } from "./workspace-tabs";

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
  return (
    <>
      <WorkspaceTabs
        items={items}
        currentId={current?.id}
        onCreate={() => show({ kind: "create" })}
        onIntent={preload}
        onReorder={reorder}
        onSelect={select}
      />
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
  // The server draws the sidebar open. A late Suspense boundary can hydrate
  // after it closed on a tablet, and still has to match that markup first.
  const hydrated = useIsHydrated();
  // Account and billing belong to no workspace.
  if (!useWorkspaceId() || !active) return null;
  return (
    <>
      {hydrated && (mobile || state === "collapsed") ? (
        <WorkspaceMenu
          items={items}
          current={active}
          onCreate={() => show({ kind: "create" })}
          onEdit={(item) => show({ item, kind: "edit" })}
          onSelect={select}
        />
      ) : (
        <span className="journl-crumb-workspace" title={active.name}>
          <WorkspaceIcon icon={active.icon} />
          <span className="truncate">{active.name}</span>
        </span>
      )}
      <CrumbSeparator />
    </>
  );
}

/** Slide an element in from the side of the workspace that just opened. */
export function useWorkspaceSlide<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const id = useWorkspaceId();
  const { list } = useWorkspaces();
  const order = useRef<string[]>([]);
  useEffect(() => {
    order.current = list.map((item) => item.id);
  }, [list]);
  const previous = useRef(id);
  useLayoutEffect(() => {
    const from = previous.current;
    if (id) previous.current = id;
    if (!id || !from || id === from) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const back = order.current.indexOf(id) < order.current.indexOf(from);
    ref.current?.animate(
      [
        { opacity: 0, transform: `translateX(${back ? -18 : 18}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }, [id]);
  return ref;
}
