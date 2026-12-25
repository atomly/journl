// @vitest-environment jsdom

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  TreeMoveProvider,
  useTreeItemMoves,
} from "~/hooks/use-tree-item-moves";
import type { MovingItem } from "~/workspaces/tree-move-picker";

const fixture = vi.hoisted(() => ({ move: vi.fn(), pending: false }));
vi.mock("~/workspaces/tree-move-picker", () => ({
  TreeMovePicker: (props: {
    anchor: Element | null;
    item: MovingItem;
    open: boolean;
  }) => (
    <output data-open={props.open}>
      {props.item.label} beside {props.anchor?.textContent}
    </output>
  ),
}));
vi.mock("~/hooks/use-move-tree-item", () => ({
  useMoveTreeItem: () => ({
    isPending: fixture.pending,
    loadedItems: () =>
      ["above", "source", "below"].map((id) => ({
        edge_id: `${id}-edge`,
        node_id: id,
        parent_node_id: null,
      })),
    mutate: fixture.move,
  }),
}));

function Row({ id }: { id: string }) {
  const moves = useTreeItemMoves({
    label: `Page ${id}`,
    node_id: id,
    parent_node_id: null,
  });
  return (
    <div data-tree-row={id}>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger>{id}</DropdownMenuTrigger>
        <DropdownMenuContent>{moves.menuItems}</DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

let container: HTMLDivElement;
let root: Root;

const render = (id?: string) =>
  act(async () =>
    root.render(<TreeMoveProvider>{id && <Row id={id} />}</TreeMoveProvider>),
  );

async function openMenu(id = "source") {
  await render(id);
  await act(async () => container.querySelector("button")?.click());
  return (label: string) => {
    const item = [
      ...document.querySelectorAll<HTMLElement>("[role=menuitem]"),
    ].find((element) => element.textContent === label);
    if (!item) throw new Error(`No ${label}`);
    return item;
  };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.move.mockReset();
  fixture.pending = false;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

test.each([
  ["Move up", "above-edge", "before"],
  ["Move down", "below-edge", "after"],
])("%s moves past the next item", async (label, anchor_edge_id, position) => {
  const item = await openMenu();
  await act(async () => item(label).click());
  expect(fixture.move).toHaveBeenCalledExactlyOnceWith({
    destination: { anchor_edge_id, parent_node_id: null, position },
    node_id: "source",
  });
});

test.each([
  ["above", "Move up"],
  ["below", "Move down"],
])("the %s item can't %s", async (id, label) => {
  const item = await openMenu(id);
  expect(item(label).getAttribute("aria-disabled")).toBe("true");
});

test("nothing moves while a move is being saved", async () => {
  fixture.pending = true;
  const item = await openMenu();
  for (const label of ["Move up", "Move down", "Move to…"])
    expect(item(label).getAttribute("aria-disabled")).toBe("true");
});

test("the panel opens beside the row, and stays when the row leaves", async () => {
  const item = await openMenu();
  await act(async () => item("Move to…").click());
  const panel = () => container.querySelector("output");
  expect(panel()?.dataset.open).toBe("true");
  expect(panel()?.textContent).toBe("Page source beside source");
  await render();
  expect(container.querySelector("[data-tree-row]")).toBeNull();
  expect(panel()?.textContent).toContain("Page source");
});
