import { cn } from "@acme/ui/utils";
import { FileText } from "lucide-react";
import { useState } from "react";
import { expect, fireEvent, fn, screen, waitFor } from "storybook/test";
import { SidebarMenuSub } from "~/components/ui/sidebar";
import type { TreeItemRef } from "~/lib/tree-model";
import preview from "../../.storybook/preview";
import {
  TreeDragProvider,
  TreeFolderIcon,
  useTreeItem,
  useTreeRoot,
} from "./tree-drag";
import { TreeDropLine } from "./tree-drag-marks";

const INDENT_PX = 12;

type Row = { folder?: string; kind: TreeItemRef["kind"]; name: string };

const rows: Row[] = [
  { kind: "folder", name: "Recipes" },
  { folder: "Recipes", kind: "page", name: "Pancakes" },
  { folder: "Recipes", kind: "page", name: "Bread" },
  { kind: "folder", name: "Archive" },
  { kind: "page", name: "Reading list" },
  { kind: "page", name: "Garden" },
];

function TreeRow({ folder, kind, name, open }: Row & { open: boolean }) {
  const { handleProps, isDragging, itemProps, rowProps } = useTreeItem({
    edgeId: name,
    item: { kind, nodeId: name },
    label: name,
    open,
    parentNodeId: folder ?? null,
  });
  return (
    <li {...itemProps} className={cn(isDragging && "opacity-40")}>
      <div {...rowProps}>
        <div
          {...handleProps}
          className="flex h-8 items-center gap-2 px-2 text-sm"
          style={{ paddingLeft: folder ? 8 + INDENT_PX : 8 }}
        >
          {kind === "folder" ? (
            <TreeFolderIcon nodeId={name} open={open} />
          ) : (
            <FileText className="size-3" />
          )}
          {name}
        </div>
      </div>
    </li>
  );
}

function Rows() {
  const [closed, setClosed] = useState<ReadonlySet<string>>(
    new Set(["Archive"]),
  );
  const { heldOpen, line, ref } = useTreeRoot({
    indent: INDENT_PX,
    parentNodeId: null,
    setFolderOpen: (id, open) =>
      setClosed((before) => {
        const next = new Set(before);
        if (open) next.delete(id);
        else next.add(id);
        return next;
      }),
  });
  const isOpen = (name: string) => heldOpen.has(name) || !closed.has(name);
  return (
    <SidebarMenuSub
      ref={ref}
      aria-label="Pages"
      className="relative mx-0 gap-0 border-none px-0"
    >
      {rows
        .filter(({ folder }) => !folder || isOpen(folder))
        .map((row) => (
          <TreeRow
            key={row.name}
            {...row}
            open={row.kind === "folder" && isOpen(row.name)}
          />
        ))}
      <TreeDropLine as="li" at={line} />
    </SidebarMenuSub>
  );
}

const meta = preview.meta({
  args: { children: <Rows />, onDrop: fn() },
  component: TreeDragProvider,
  decorators: [
    (Story) => (
      <div className="w-60 rounded-2xl bg-sidebar p-3 text-sidebar-foreground">
        <Story />
      </div>
    ),
  ],
  parameters: {
    a11y: {
      config: {
        rules: [
          {
            // The held row is dimmed and can't be used. Its name is readable
            // beside the pointer.
            id: "color-contrast",
            selector: '*:not([data-tree-item="Garden"] *)',
          },
        ],
      },
    },
  },
});

/** A place on a row, from 0 for its top to 1 for its bottom. */
function on(name: string, part: number) {
  const row = document.querySelector(`[data-tree-row="${name}"]`);
  if (!row) throw new Error(`Missing the row of ${name}`);
  const { height, left, top } = row.getBoundingClientRect();
  return { clientX: left + 60, clientY: top + height * part };
}

/** Holds a row over a place, and keeps holding it. */
async function hold(name: string, over: string, part: number) {
  await fireEvent.mouseDown(screen.getByText(name), {
    button: 0,
    ...on(name, 0.5),
  });
  await fireEvent.mouseMove(document, on(name, 0.9));
  await waitFor(() => expect(label()).toHaveTextContent(name));
  await fireEvent.mouseMove(document, on(over, part));
}

const line = () => document.querySelector('[data-slot="tree-drop-line"]');
const label = () => document.querySelector('[data-slot="tree-drag-label"]');
const top = (element: Element | null) =>
  element?.getBoundingClientRect().top ?? Number.NaN;

/** One line shows where the page lands. The rows stay where they are. */
export const BetweenPages = meta.story({
  play: async () => {
    const before = on("Garden", 0).clientY;
    await hold("Garden", "Pancakes", 0.9);
    await waitFor(() =>
      expect(Math.abs(top(line()) - on("Pancakes", 1).clientY)).toBeLessThan(2),
    );
    await expect(on("Garden", 0).clientY).toBe(before);
  },
});

/** The line starts further in, and the folder's icon takes its color. */
export const IntoAFolder = meta.story({
  play: async ({ args }) => {
    await hold("Garden", "Archive", 0.5);
    await waitFor(() =>
      expect(document.querySelector("[data-landing]")).not.toBeNull(),
    );
    await expect(line()).not.toBeNull();
    await expect(args.onDrop).not.toHaveBeenCalled();
  },
});

/** Letting go moves it. A place that changes nothing has no line. */
export const Drop = meta.story({
  play: async ({ args }) => {
    await hold("Garden", "Garden", 0.6);
    await expect(line()).toBeNull();
    await fireEvent.mouseMove(document, on("Recipes", 0.1));
    await fireEvent.mouseUp(document, on("Recipes", 0.1));
    await waitFor(() => expect(args.onDrop).toHaveBeenCalledOnce());
    await expect(line()).toBeNull();
    await expect(label()).toBeNull();
  },
});
