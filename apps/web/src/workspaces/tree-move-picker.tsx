"use client";

import { toast } from "@acme/ui/toast";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, type RefObject, useEffect, useRef } from "react";
import { type MoveChoice, MovePicker } from "~/components/move-picker";
import { useMoveTreeItem } from "~/hooks/use-move-tree-item";
import { folderName } from "~/lib/page-and-folder-names";
import { useWorkspaceTRPC } from "~/trpc/react";
import { useMoveToWorkspace } from "./use-move-to-workspace";
import { useWorkspaces } from "./use-workspaces";

export type MovingItem = {
  label: string;
  node_id: string;
  parent_node_id: string | null;
};

/** Moves a page or folder to any folder, in any workspace. */
export function TreeMovePicker({
  anchor,
  item,
  listRef,
  onOpenChange,
  open,
  side,
}: Pick<
  ComponentProps<typeof MovePicker>,
  "anchor" | "onOpenChange" | "open" | "side"
> & {
  item: MovingItem;
  /** Takes the focus after a move, because the row can be gone by then. */
  listRef: RefObject<HTMLElement | null>;
}) {
  const chose = useRef(false);
  useEffect(() => {
    if (open) chose.current = false;
  }, [open]);
  const client = useQueryClient();
  const trpcFor = useWorkspaceTRPC();
  const { active, list } = useWorkspaces();
  const { mutateAsync: moveItem } = useMoveTreeItem();
  const { move } = useMoveToWorkspace();
  const workspaces = active
    ? [active, ...list.filter(({ id }) => id !== active.id)]
    : list;
  const folders = useQueries({
    queries: workspaces.map(({ id }) => ({
      ...trpcFor(id).folders.getByUser.queryOptions(),
      enabled: open,
    })),
  });
  if (!active) return null;

  async function moveHere({ folderId, workspace }: MoveChoice) {
    const refreshPages = () =>
      void client.invalidateQueries({
        queryKey: trpcFor(workspace.id).pages.getAll.pathKey(),
      });
    const { previous } = await moveItem({
      destination: { parent_node_id: folderId },
      node_id: item.node_id,
    });
    refreshPages();
    const name = folders[0]?.data?.find(
      (folder) => folder.node_id === folderId,
    )?.name;
    const id = toast.add({
      actionProps: {
        children: "Undo",
        onClick: () => {
          toast.close(id);
          moveItem({ destination: previous, node_id: item.node_id }).then(
            refreshPages,
            // The move itself says that it failed.
            () => undefined,
          );
        },
      },
      title: `Moved to ${folderId ? folderName(name) : workspace.name}`,
      type: "success",
    });
  }

  return (
    <MovePicker
      anchor={anchor}
      finalFocus={() => {
        const actions = anchor?.matches("button")
          ? anchor
          : anchor?.querySelector('button[aria-haspopup="menu"]');
        return !chose.current && actions instanceof HTMLElement
          ? actions
          : listRef.current;
      }}
      open={open}
      side={side}
      onOpenChange={onOpenChange}
      groups={workspaces.map((workspace, index) => ({
        folders: (folders[index]?.data ?? []).flatMap((folder) =>
          folder.node_id && folder.edge_id
            ? [
                {
                  name: folder.name,
                  node_id: folder.node_id,
                  parent_node_id: folder.parent_node_id,
                },
              ]
            : [],
        ),
        here: workspace.id === active.id ? item.parent_node_id : undefined,
        workspace,
      }))}
      label={item.label}
      movingId={item.node_id}
      status={
        folders.some((query) => query.isError)
          ? "Couldn’t load every folder. Check your connection."
          : folders.some((query) => query.isLoading)
            ? "Loading folders…"
            : undefined
      }
      onChoose={(choice) => {
        chose.current = true;
        onOpenChange(false);
        if (choice.workspace.id === active.id)
          moveHere(choice).catch(() => undefined);
        else
          void move({
            destination: { parent_node_id: choice.folderId },
            from: active.id,
            nodeId: item.node_id,
            to: choice.workspace,
          });
      }}
    />
  );
}
