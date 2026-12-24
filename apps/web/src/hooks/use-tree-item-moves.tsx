"use client";

import { DropdownMenuItem } from "@acme/ui/dropdown-menu";
import { ArrowDown, ArrowUp, FolderInput } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useRef,
  useState,
} from "react";
import { useMoveTreeItem } from "~/hooks/use-move-tree-item";
import { type MovingItem, TreeMovePicker } from "~/workspaces/tree-move-picker";

const MoveContext = createContext<((item: MovingItem) => void) | null>(null);

// Keep one picker mounted outside the rows: a move removes the source row
// immediately, but its save, message and keyboard focus must survive.
export function TreeMoveProvider({
  children,
  side,
}: {
  children: ReactNode;
  side?: ComponentProps<typeof TreeMovePicker>["side"];
}) {
  const [moving, setMoving] = useState<{
    anchor: Element | null;
    item: MovingItem;
  }>();
  const [open, setOpen] = useState(false);
  const section = useRef<HTMLElement>(null);
  return (
    <MoveContext
      value={(item) => {
        const row = `[data-tree-row="${CSS.escape(item.node_id)}"]`;
        setMoving({
          anchor: section.current?.querySelector(row) ?? section.current,
          item,
        });
        setOpen(true);
      }}
    >
      <section
        ref={section}
        tabIndex={-1}
        aria-label="Page tree"
        className="flex min-h-0 flex-1 flex-col"
      >
        {children}
      </section>
      {moving && (
        <TreeMovePicker
          key={moving.item.node_id}
          anchor={moving.anchor}
          listRef={section}
          item={moving.item}
          onOpenChange={setOpen}
          open={open}
          side={side}
        />
      )}
    </MoveContext>
  );
}

export function useTreeItemMoves(item?: MovingItem) {
  const openPicker = useContext(MoveContext);
  const { mutate, isPending, loadedItems } = useMoveTreeItem();
  if (!item) return { menuItems: null };
  const siblings = loadedItems().filter(
    (entry) => entry.parent_node_id === item.parent_node_id,
  );
  const index = siblings.findIndex((entry) => entry.node_id === item.node_id);
  const step = (
    sibling: (typeof siblings)[number] | undefined,
    position: "before" | "after",
  ) => ({
    disabled: isPending || !sibling,
    onClick: () => {
      if (sibling)
        mutate({
          destination: {
            anchor_edge_id: sibling.edge_id,
            parent_node_id: item.parent_node_id,
            position,
          },
          node_id: item.node_id,
        });
    },
  });
  return {
    menuItems: (
      <>
        <DropdownMenuItem
          {...step(index > 0 ? siblings[index - 1] : undefined, "before")}
        >
          <ArrowUp />
          Move up
        </DropdownMenuItem>
        <DropdownMenuItem
          {...step(index < 0 ? undefined : siblings[index + 1], "after")}
        >
          <ArrowDown />
          Move down
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={isPending || !openPicker}
          onClick={() => openPicker?.(item)}
        >
          <FolderInput />
          Move to…
        </DropdownMenuItem>
      </>
    ),
  };
}
