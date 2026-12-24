"use client";

import { toast } from "@acme/ui/toast";
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  startTransition,
  useContext,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
} from "react";
import { useSidebar } from "~/components/ui/sidebar";
import { useAccountTRPC, useTRPC } from "~/trpc/react";
import {
  switchWorkspacePath,
  useWorkspaceId,
  workspacePath,
} from "./navigation";
import { usePreloadTrees } from "./use-preload-trees";
import { shortcutIndex, useIsMac } from "./use-shortcuts";
import { useWorkspaces } from "./use-workspaces";
import {
  listenForWorkspaceChanges,
  notifyWorkspaceChanges,
} from "./workspace-changes";
import { WorkspaceDialog, type WorkspaceDialogView } from "./workspace-dialog";

type Workspace = ReturnType<typeof useWorkspaces>["list"][number];

const WorkspaceContext = createContext<{
  items: (Workspace & { href: string })[];
  /** The workspace on screen, or the one that is opening. */
  current: Workspace | undefined;
  dialog: ReactNode;
  /** Load what the sidebar needs, because a switch is likely. */
  preload: (id: string) => void;
  select: (id: string) => void;
  show: (view: WorkspaceDialogView) => void;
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
  const routeId = useWorkspaceId();
  const { active, list } = useWorkspaces();
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const mac = useIsMac();
  const [view, setView] = useState<WorkspaceDialogView | null>(null);
  const contents = useQuery({
    ...account.workspace.counts.queryOptions(
      view?.kind === "delete" ? { id: view.item.id } : skipToken,
    ),
    // Always count again: this is what the user agrees to delete.
    gcTime: 0,
    staleTime: 0,
  });
  const preload = usePreloadTrees({
    current: routeId,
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

  const create = useMutation(account.workspace.create.mutationOptions());
  const update = useMutation(account.workspace.update.mutationOptions());
  const remove = useMutation(account.workspace.remove.mutationOptions());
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
  const refresh = () => client.invalidateQueries({ queryKey: listKey });

  const open = (id: string, href: string) =>
    startTransition(() => {
      setCurrentId(id);
      router.push(href);
    });
  const select = (id: string) => {
    if (id === routeId) return;
    // Read the address now. Following `useSearchParams` would opt the shell
    // out of static rendering only to keep the Folders tab.
    const { pathname, search } = window.location;
    open(id, switchWorkspacePath(pathname + search, id));
  };
  const reorder = (ids: string[]) => {
    void client.cancelQueries({ queryKey: listKey });
    client.setQueryData(listKey, (rows) => {
      const byId = new Map(rows?.map((row) => [row.id, row]));
      return ids.flatMap((id) => byId.get(id) ?? []);
    });
    saveOrder({ ids });
  };

  const latest = useRef({ list, select });
  latest.current = { list, select };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const index = shortcutIndex(event, mac);
      const item = index === undefined ? undefined : latest.current.list[index];
      if (!item) return;
      event.preventDefault();
      // Don't pull the page away from under an open dialog.
      if (document.querySelector('[data-slot="dialog-content"]')) return;
      latest.current.select(item.id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mac]);

  const dialog = (
    <WorkspaceDialog
      view={view}
      onViewChange={setView}
      items={list}
      contents={{
        data: contents.data,
        isError: contents.isError,
        refetch: () => void contents.refetch(),
      }}
      onSave={async (identity, id) => {
        if (id) {
          await update.mutateAsync({ ...identity, id });
          notifyWorkspaceChanges("list");
          await refresh();
          return;
        }
        const added = await create.mutateAsync(identity);
        notifyWorkspaceChanges("list");
        await refresh();
        setOpenMobile(false);
        open(added.id, workspacePath("/journal", added.id));
      }}
      onRemove={async ({ id, name }) => {
        const { workspaceId } = await remove.mutateAsync({ id, name });
        notifyWorkspaceChanges("content");
        // Leave first: the open route belongs to what was just deleted.
        if (id === active?.id)
          router.replace(switchWorkspacePath(pathname, workspaceId));
        await refresh();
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
        list.map((item) => ({
          ...item,
          href: switchWorkspacePath(pathname, item.id),
        })),
      [list, pathname],
    ),
    preload,
    reorder,
    select,
    show: setView,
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
