"use client";

import { toast } from "@acme/ui/toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import {
  createContext,
  type ReactNode,
  startTransition,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useOptimistic,
  useRef,
  useState,
} from "react";
import { useSidebar } from "~/components/ui/sidebar";
import { useAccountTRPC, useTRPC } from "~/trpc/react";
import { sameView } from "./same-view";
import { usePreloadTrees } from "./use-preload-trees";
import { shortcutIndex, useIsMac } from "./use-shortcuts";
import { useWorkspaces } from "./use-workspaces";
import {
  listenForWorkspaceChanges,
  notifyWorkspaceChanges,
} from "./workspace-changes";
import { WorkspaceEditor, type WorkspaceEditorView } from "./workspace-editor";

type Workspace = ReturnType<typeof useWorkspaces>["list"][number];

const WorkspaceContext = createContext<{
  items: (Workspace & { href: string; prefetch?: boolean })[];
  /** The workspace on screen, or the one that is opening. */
  current: Workspace | undefined;
  dialog: ReactNode;
  /** Load what the sidebar needs, because a switch is likely. */
  preload: (id: string) => void;
  select: (id: string) => void;
  show: (view: WorkspaceEditorView) => void;
  reorder: (ids: string[]) => void;
} | null>(null);

/**
 * Switches, orders and edits workspaces for the sidebar and the header.
 *
 * Mount it once, around both. It also handles the shortcuts, remembers the
 * last workspace used, and follows changes made in other tabs.
 */
export function WorkspaceProvider({
  children,
  owner,
}: {
  children: ReactNode;
  owner: string;
}) {
  const account = useAccountTRPC();
  const trpc = useTRPC();
  const client = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const { workspaceId: routeId } = useParams<{ workspaceId?: string }>();
  const { active, list } = useWorkspaces();
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const mac = useIsMac();
  const [editing, setEditing] = useState(false);
  const [view, setView] = useState<WorkspaceEditorView>({ kind: "create" });
  const preload = usePreloadTrees({
    current: active?.id,
    ids: list.map((item) => item.id),
    owner,
  });
  const [currentId, setCurrentId] = useOptimistic(active?.id);
  const listKey = account.workspace.list.queryKey();

  const { mutate: visit } = useMutation(
    trpc.workspace.visit.mutationOptions({ scope: { id: "workspace-visit" } }),
  );
  const visited = useRef("");
  useEffect(() => {
    if (!routeId || visited.current === routeId) return;
    visited.current = routeId;
    visit();
  }, [routeId, visit]);

  useEffect(
    () =>
      listenForWorkspaceChanges((content) => {
        if (content) {
          void client.invalidateQueries();
          router.refresh();
        } else {
          void client.invalidateQueries({
            queryKey: account.workspace.list.queryKey(),
          });
        }
      }),
    [account, client, router],
  );

  const { mutate: saveOrder } = useMutation(
    account.workspace.reorder.mutationOptions({
      onError: () =>
        toast.add({
          description: "Couldn’t save the new order. Please try again.",
          priority: "high",
          type: "error",
        }),
      onSettled: () => client.invalidateQueries({ queryKey: listKey }),
      onSuccess: () => notifyWorkspaceChanges("list"),
      // Send quick changes in order, so the last one wins.
      scope: { id: "workspace-order" },
    }),
  );

  const open = (id: string, href: string) =>
    startTransition(() => {
      setCurrentId(id);
      router.push(href);
    });
  const select = (id: string) => {
    if (id !== routeId) open(id, sameView({ pathname, search }, id));
  };
  const reorder = (ids: string[]) => {
    void client.cancelQueries({ queryKey: listKey });
    client.setQueryData(listKey, (rows) => {
      const byId = new Map(rows?.map((row) => [row.id, row]));
      return ids.flatMap((id) => byId.get(id) ?? []);
    });
    saveOrder({ ids });
  };

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const index = shortcutIndex(event, mac);
    const item = index === undefined ? undefined : list[index];
    if (!item) return;
    event.preventDefault();
    select(item.id);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const dialog = (
    <WorkspaceEditor
      open={editing}
      onOpenChange={setEditing}
      view={view}
      onViewChange={setView}
      onCreated={(id) => {
        setOpenMobile(false);
        open(id, `/w/${id}/journal`);
      }}
      onRemoved={(id, continueIn) => {
        if (id === active?.id)
          router.replace(sameView({ pathname, search }, continueIn));
      }}
    />
  );
  const inSheet = isMobile && openMobile;
  const value = {
    current: list.find((item) => item.id === currentId) ?? active,
    // Inside the open navigation sheet the dialog has to be its child, or the
    // sheet would treat a press in the dialog as a press outside itself.
    dialog: inSheet ? dialog : null,
    items: useMemo(
      () =>
        list.map((item) => {
          const href = sameView({ pathname, search }, item.id);
          return {
            ...item,
            href,
            // Pages and Explore load their content in the browser, so
            // preloading all of them never shows old content.
            prefetch: !href.includes("/journal") || undefined,
          };
        }),
      [list, pathname, search],
    ),
    preload,
    reorder,
    select,
    show: (next: WorkspaceEditorView) => {
      setView(next);
      setEditing(true);
    },
  };
  return (
    <WorkspaceContext.Provider value={value}>
      {children}
      {!inSheet && dialog}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspaceSwitcher() {
  const context = useContext(WorkspaceContext);
  if (!context)
    throw new Error("useWorkspaceSwitcher needs a WorkspaceProvider");
  return context;
}
