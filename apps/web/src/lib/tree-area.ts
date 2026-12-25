import type { Point } from "./pointer";
import { findTreeDrop, readTreeRows } from "./tree-drop";
import type { TreeDragData } from "./tree-model";

/** How far outside the tree the pointer can be and still point at its edge. */
const SLACK = { bottom: 12, side: 16, top: 36 };
/** Close to an edge of the scroller, the tree scrolls under the pointer. */
const SCROLL = { edge: 26, step: 4 };

/** A page tree on screen that things can be dropped in. */
export type Tree = {
  element: HTMLElement;
  /** How much further in each level of folders starts. */
  indent: number;
  /** The folder it shows, or `null` for the whole workspace. */
  parentNodeId: string | null;
  setFolderOpen: (nodeId: string, open: boolean) => void;
  /** The empty space below it still belongs to it. */
  fill?: boolean;
};

function scrollerOf(element: HTMLElement) {
  for (
    let current: HTMLElement | null = element;
    current;
    current = current.parentElement
  ) {
    if (
      current.scrollHeight > current.clientHeight &&
      /auto|scroll/.test(getComputedStyle(current).overflowY)
    )
      return current;
  }
  return document.documentElement;
}

function visibleArea(element: HTMLElement) {
  const { bottom, top } = element.getBoundingClientRect();
  return {
    bottom: Math.min(bottom, window.innerHeight),
    top: Math.max(top, 0),
  };
}

/** Where the dragged item would land in a tree, with the line inside of it. */
export function locateDrop(tree: Tree, { x, y }: Point, item: TreeDragData) {
  const { element, fill, indent, parentNodeId } = tree;
  const box = element.getBoundingClientRect();
  const area = visibleArea(scrollerOf(element));
  if (
    x < box.left - SLACK.side ||
    x > box.right + SLACK.side ||
    y < Math.max(box.top, area.top) - SLACK.top ||
    y > (fill ? area.bottom : Math.min(box.bottom + SLACK.bottom, area.bottom))
  )
    return;
  const drop = findTreeDrop({
    empty: { left: box.left + 8, top: box.top + 2 },
    indent,
    parentNodeId,
    rows: readTreeRows(element, item.item.nodeId),
    y,
  });
  return (
    drop && {
      ...drop,
      line: {
        // Positions inside an element start after its border.
        left: drop.line.left - box.left - element.clientLeft,
        top: drop.line.top - box.top - element.clientTop + element.scrollTop,
      },
      root: element,
    }
  );
}

/** The first place in a tree, wherever the pointer is. */
export function locateTop(tree: Tree, item: TreeDragData) {
  const { left, top } = tree.element.getBoundingClientRect();
  return locateDrop(tree, { x: left, y: top - 1 }, item);
}

/** Scrolls a tree that is longer than its space, to reach the rest of it. */
export function scrollNearEdge(tree: Tree, { x, y }: Point) {
  const box = tree.element.getBoundingClientRect();
  if (x < box.left - SLACK.side || x > box.right + SLACK.side) return;
  const scroller = scrollerOf(tree.element);
  const area = visibleArea(scroller);
  if (y > area.top - SLACK.top && y < area.top + SCROLL.edge)
    scroller.scrollTop -= SCROLL.step;
  else if (y < area.bottom && y > area.bottom - SCROLL.edge)
    scroller.scrollTop += SCROLL.step;
}
