import { cn } from "@acme/ui/utils";
import { FileText } from "lucide-react";
import { useCallback, useState } from "react";
import { expect, fireEvent, fn, screen, waitFor } from "storybook/test";
import { SidebarMenuSub } from "~/components/ui/sidebar";
import type { TreeItemRef } from "~/lib/tree-model";
import preview from "../../.storybook/preview";
import {
  dropSpot,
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
  const [chosen, setChosen] = useState<Record<string, boolean>>({
    Recipes: true,
  });
  const setFolderOpen = useCallback(
    (id: string, open: boolean) =>
      setChosen((before) => ({ ...before, [id]: open })),
    [],
  );
  const { line, openFolders, ref } = useTreeRoot({
    indent: INDENT_PX,
    openFolders: chosen,
    parentNodeId: null,
    setFolderOpen,
  });
  return (
    <SidebarMenuSub
      ref={ref}
      aria-label="Pages"
      className="relative mx-0 gap-0 border-none px-0"
    >
      {rows
        .filter(({ folder }) => !folder || openFolders[folder])
        .map((row) => (
          <TreeRow key={row.name} {...row} open={!!openFolders[row.name]} />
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

/**
 * Presses a row. The tests set the size of the window before the first story,
 * and the browser reports it with the next frame. That would end a drag.
 */
async function press(name: string) {
  await new Promise(requestAnimationFrame);
  await fireEvent.mouseDown(screen.getByText(name), {
    button: 0,
    ...on(name, 0.5),
  });
}

/** Holds a row over a place, and keeps holding it. */
async function hold(name: string, over: string, part: number) {
  await press(name);
  await fireEvent.mouseMove(document, on(name, 0.9));
  await waitFor(() => expect(label()).toHaveTextContent(name));
  await fireEvent.mouseMove(document, on(over, part));
}

const line = () => document.querySelector('[data-slot="tree-drop-line"]');
const label = () => document.querySelector('[data-slot="tree-drag-label"]');
const left = (element: Element | null) =>
  element?.getBoundingClientRect().left ?? Number.NaN;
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

/** A fast pointer can be there with the move that starts the drag. */
export const InOneMove = meta.story({
  play: async () => {
    await press("Garden");
    await fireEvent.mouseMove(document, on("Pancakes", 0.9));
    await waitFor(() =>
      expect(Math.abs(top(line()) - on("Pancakes", 1).clientY)).toBeLessThan(2),
    );
  },
});

/** The line starts further in, and the folder's icon takes its color. */
export const IntoAFolder = meta.story({
  play: async ({ args }) => {
    await hold("Garden", "Archive", 0.1);
    await waitFor(() => expect(line()).not.toBeNull());
    const outside = left(line());
    await fireEvent.mouseMove(document, on("Archive", 0.5));
    await waitFor(() =>
      expect(document.querySelector("[data-landing]")).not.toBeNull(),
    );
    await expect(left(line()) - outside).toBeCloseTo(INDENT_PX, 0);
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

/** Escape puts the page back. */
export const Cancelled = meta.story({
  play: async ({ args, userEvent }) => {
    await hold("Garden", "Pancakes", 0.9);
    await waitFor(() => expect(line()).not.toBeNull());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(line()).toBeNull());
    await expect(label()).toBeNull();
    await fireEvent.mouseUp(document, on("Pancakes", 0.9));
    await expect(args.onDrop).not.toHaveBeenCalled();
  },
});

const spots = {
  describe: () => "Place in the box.",
  onDrop: fn(),
  onOver: fn(),
};

/** A place outside of the tree that things can be dropped on, without a line. */
export const OntoASpot = meta.story({
  args: {
    children: (
      <>
        <Rows />
        <p {...dropSpot("box")} className="mt-2 rounded-md border p-2 text-sm">
          Box
        </p>
      </>
    ),
    spots,
  },
  play: async ({ args }) => {
    await hold("Garden", "Pancakes", 0.9);
    await waitFor(() => expect(line()).not.toBeNull());
    const { left, top } = screen.getByText("Box").getBoundingClientRect();
    const box = { clientX: left + 8, clientY: top + 8 };
    await fireEvent.mouseMove(document, box);
    await waitFor(() => expect(spots.onOver).toHaveBeenLastCalledWith("box"));
    await waitFor(() => expect(line()).toBeNull());
    await fireEvent.mouseUp(document, box);
    await waitFor(() =>
      expect(spots.onDrop).toHaveBeenCalledWith(
        expect.objectContaining({ label: "Garden" }),
        "box",
      ),
    );
    await expect(args.onDrop).not.toHaveBeenCalled();
  },
});
