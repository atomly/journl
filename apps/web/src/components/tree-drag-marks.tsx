import { FileText, FolderClosed } from "lucide-react";
import type { ReactNode, Ref } from "react";
import type { TreeDrop } from "~/lib/tree-drop";
import type { TreeItemRef } from "~/lib/tree-model";

/** The one line that shows where a dragged item lands. */
export function TreeDropLine({
  as: Tag = "div",
  at,
}: {
  /** What the tree around it may contain. */
  as?: "div" | "li";
  /** Its start, inside of the tree. Without one there is no line. */
  at: TreeDrop["line"] | undefined;
}) {
  return (
    at && (
      <Tag
        aria-hidden
        data-slot="tree-drop-line"
        className="before:-translate-1/2 pointer-events-none absolute right-2 z-20 -mt-px h-0.5 list-none rounded-full bg-ring before:absolute before:top-1/2 before:size-1.5 before:rounded-full before:bg-ring"
        style={at}
      />
    )
  );
}

/**
 * The name of the dragged item, beside the pointer. Move it with a `transform`.
 *
 * dnd-kit's `DragOverlay` can't do this. It follows the row that was picked up,
 * and that row is hidden while the sidebar shows another workspace.
 */
export function TreeDragLabel({
  children,
  kind,
  ref,
}: {
  children: ReactNode;
  kind: TreeItemRef["kind"];
  ref?: Ref<HTMLDivElement>;
}) {
  const Icon = kind === "folder" ? FolderClosed : FileText;
  return (
    <div
      ref={ref}
      aria-hidden
      data-slot="tree-drag-label"
      className="pointer-events-none fixed top-0 left-0 z-6000"
    >
      {/* On touch screens it stays clear of the finger. */}
      <span className="flex h-8 pointer-coarse:h-10 max-w-50 pointer-coarse:-translate-x-5 translate-x-3 pointer-coarse:-translate-y-14 translate-y-2.5 items-center gap-2 rounded-xs border bg-popover px-2.5 text-popover-foreground text-sm shadow-md">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate">{children}</span>
      </span>
    </div>
  );
}
