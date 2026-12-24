import type { TreeDestination } from "~/trpc/cache/tree-cache";

/** Where a row of the page tree is on screen, and where it is in the tree. */
export type TreeRow = {
  nodeId: string;
  edgeId: string;
  parentNodeId: string | null;
  label: string;
  /** Only folders have it. */
  open?: boolean;
  /** It is being dragged, or it is inside the folder that is. */
  held: boolean;
  top: number;
  bottom: number;
  left: number;
};

export type TreeDrop = {
  destination: TreeDestination;
  /** The folder whose first place this is. */
  into?: { nodeId: string; open: boolean };
  /** For screen readers. */
  description: string;
  line: { left: number; top: number };
};

/** On a folder, above this part of the row means before the folder. */
const BEFORE_FOLDER = 0.3;
/** On a closed folder, below this part of the row means after the folder. */
const AFTER_FOLDER = 0.72;

/**
 * Where something would land when it is let go at `y`.
 *
 * @returns Nothing when letting go would not move it.
 */
export function findTreeDrop({
  rows,
  y,
  parentNodeId,
  indent,
  empty,
}: {
  /** Every visible row, from top to bottom. */
  rows: readonly TreeRow[];
  y: number;
  /** The folder that the tree shows, or `null` for the whole workspace. */
  parentNodeId: string | null;
  /** How much further in each level of folders starts. */
  indent: number;
  /** Where the line goes in a tree without rows. */
  empty: TreeDrop["line"];
}): TreeDrop | undefined {
  const last = rows.at(-1);
  if (!last)
    return {
      description: "Place at the top.",
      destination: { parent_node_id: parentNodeId },
      line: empty,
    };

  const beside = (row: TreeRow, position: "after" | "before") => {
    const siblings = rows.filter(
      (other) => other.parentNodeId === row.parentNodeId,
    );
    const next =
      siblings[siblings.indexOf(row) + (position === "before" ? -1 : 1)];
    if (row.held || next?.held) return;
    return {
      description: `Place ${position} ${row.label}.`,
      destination: {
        anchor_edge_id: row.edgeId,
        parent_node_id: row.parentNodeId,
        position,
      },
      line: {
        left: row.left,
        top: position === "before" ? row.top : row.bottom,
      },
    };
  };

  const row = rows.find(({ bottom }) => y < bottom);
  if (!row) {
    const end = rows
      .filter((other) => other.parentNodeId === parentNodeId)
      .at(-1);
    if (!end || end.held) return;
    return {
      description: "Place at the end.",
      // More rows may still have to load, so don't name the last one.
      destination: { parent_node_id: parentNodeId, position: "after" },
      line: { left: end.left, top: last.bottom },
    };
  }
  if (row.held) return;
  const part = (y - row.top) / (row.bottom - row.top);
  if (row.open === undefined)
    return beside(row, part < 0.5 ? "before" : "after");
  if (part < BEFORE_FOLDER) return beside(row, "before");
  if (!row.open && part >= AFTER_FOLDER) return beside(row, "after");
  if (rows.find((other) => other.parentNodeId === row.nodeId)?.held) return;
  return {
    description: `Place in ${row.label}.`,
    destination: { parent_node_id: row.nodeId },
    into: { nodeId: row.nodeId, open: row.open },
    line: { left: row.left + indent, top: row.bottom },
  };
}

/** Read the rows that `useTreeItem` marked inside an element. */
export function readTreeRows(
  root: Element,
  heldNodeId: string | undefined,
): TreeRow[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>("[data-tree-row]"),
    (element) => {
      const { bottom, height, left, top } = element.getBoundingClientRect();
      // Phones and desktops each have their own icon, and hide the other's.
      const icon = Array.from(element.querySelectorAll("svg"), (svg) =>
        svg.getBoundingClientRect(),
      ).find(({ width }) => width > 0);
      const { treeEdge, treeLabel, treeOpen, treeParent, treeRow } =
        element.dataset;
      return height > 0 && treeEdge && treeRow
        ? [
            {
              bottom,
              edgeId: treeEdge,
              held:
                heldNodeId !== undefined &&
                !!element.closest(
                  `[data-tree-item="${CSS.escape(heldNodeId)}"]`,
                ),
              label: treeLabel || "item",
              left: icon?.left ?? left,
              nodeId: treeRow,
              open: treeOpen === undefined ? undefined : treeOpen === "true",
              parentNodeId: treeParent || null,
              top,
            },
          ]
        : [];
    },
  ).flat();
}
