"use client";
import {
  type Activators,
  DndContext,
  type SensorInstance,
  type SensorProps,
  TouchSensor,
  useDraggable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import {
  type ReactNode,
  type TouchEvent as ReactTouchEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { BlockDropLine } from "../engine/block-drop-line";
import { blockId } from "../engine/block-id";
import { editBlocks, selectedBlock, selectedBlocks } from "../engine/commands";
import { blockAt } from "../engine/identity";
import { closeEditorHistory } from "../engine/metadata";

export const BLOCK_DRAG_DISTANCE = 6;

type Point = { x: number; y: number };

/**
 * Reports one finger that drags a handle.
 *
 * dnd-kit's `TouchSensor` clears the page's selection, which loses the caret.
 * Its updates can also arrive after a quick release or the next tap, so this
 * one applies them at once.
 */
class FingerSensor implements SensorInstance {
  static activators: Activators<{ point: RefObject<Point | null> }> = [
    {
      eventName: "onTouchStart",
      handler: ({ nativeEvent }: ReactTouchEvent) =>
        nativeEvent.touches.length === 1,
    },
  ];
  static setup = TouchSensor.setup;
  autoScrollEnabled = true;

  constructor({
    active,
    event,
    onAbort,
    onCancel,
    onEnd,
    onMove,
    onStart,
    options: { point },
  }: SensorProps<{ point: RefObject<Point | null> }>) {
    const finger = event instanceof TouchEvent && event.touches[0];
    if (!finger) return;
    const start = { x: finger.clientX, y: finger.clientY };
    const listening = new AbortController();
    let dragging = false;

    const listen = (
      target: EventTarget,
      type: string,
      listener: (event: Event) => void,
    ) =>
      target.addEventListener(type, listener, {
        passive: false,
        signal: listening.signal,
      });
    const finish = (report: () => void) => {
      listening.abort();
      if (!dragging) onAbort(active);
      flushSync(report);
    };
    const cancel = () => finish(onCancel);

    // Touches go to the element they started on, even after it was removed.
    listen(finger.target, "touchmove", (event) => {
      const touch = event instanceof TouchEvent && event.touches[0];
      if (!touch) return;
      point.current = { x: touch.clientX, y: touch.clientY };
      const { x, y } = point.current;
      if (!dragging) {
        if (Math.hypot(x - start.x, y - start.y) <= BLOCK_DRAG_DISTANCE) return;
        dragging = true;
        flushSync(() => onStart(start));
      }
      event.preventDefault();
      onMove(point.current);
    });
    listen(finger.target, "touchend", (event) => {
      // The end of a drag is not a click.
      if (dragging) event.preventDefault();
      finish(onEnd);
    });
    listen(finger.target, "touchcancel", cancel);
    listen(document, "touchstart", (event) => {
      if (event instanceof TouchEvent && event.touches.length > 1) cancel();
    });
    listen(document, "keydown", (event) => {
      if (event instanceof KeyboardEvent && event.key === "Escape") cancel();
    });
    listen(document, "visibilitychange", cancel);
    listen(window, "resize", cancel);
    // A long press opens a menu or starts the browser's own drag.
    listen(window, "contextmenu", (event) => event.preventDefault());
    listen(window, "dragstart", (event) => event.preventDefault());
  }
}

type Drop = {
  parentId: string | null;
  afterId: string | null;
  /** The block that the line shows above or below. */
  target: { after: boolean; element: HTMLElement };
};
function destination(
  editor: Editor,
  ids: string[],
  x: number,
  y: number,
): Drop | null {
  const root = editor.view.dom;
  const bounds = root.getBoundingClientRect();
  if (
    x < bounds.left - 64 ||
    x > bounds.right + 16 ||
    y < bounds.top ||
    y > bounds.bottom
  )
    return null;
  const row = [
    ...root.querySelectorAll<HTMLElement>("[data-better-editor-body]"),
  ]
    .filter((row) => row.closest(".better-editor-tiptap") === root)
    .find((row) => {
      const rect = row.getBoundingClientRect();
      return rect.height > 0 && y >= rect.top && y <= rect.bottom;
    });
  const wrapper = row?.closest<HTMLElement>("[data-block-id]");
  if (!row || !wrapper?.dataset.blockId) return null;
  // Never drop onto a selected subtree, including a selected parent's children.
  let ancestor: HTMLElement | null = wrapper;
  while (ancestor && ancestor !== root) {
    if (ids.includes(ancestor.dataset.blockId ?? "")) return null;
    ancestor = ancestor.parentElement;
  }
  const target = blockAt(editor.state.doc, wrapper.dataset.blockId);
  const state = editor.state.apply(
    editor.state.tr.setSelection(
      NodeSelection.create(editor.state.doc, target.pos),
    ),
  );
  const block = selectedBlock(state);
  if (!block) return null;
  const rect = row.getBoundingClientRect();
  const after = y >= rect.top + rect.height / 2;
  let afterId: string | null = after ? block.id : null;
  if (!after) {
    for (let i = block.index - 1; i >= 0; i--) {
      const previous = blockId(block.siblings.child(i));
      if (!ids.includes(previous)) {
        afterId = previous;
        break;
      }
    }
  }
  return {
    afterId,
    parentId: block.parentId,
    target: { after, element: wrapper },
  };
}

type Handle = Pick<
  ReturnType<typeof useDraggable>,
  "listeners" | "attributes" | "setActivatorNodeRef"
>;
function DraggableHandle({
  editor,
  id,
  children,
}: {
  editor: Editor;
  id: string;
  children: (handle: Handle) => ReactNode;
}) {
  const handle = useDraggable({ id });
  useEffect(() => {
    try {
      const node = editor.view.nodeDOM(blockAt(editor.state.doc, id).pos);
      if (node instanceof HTMLElement) handle.setNodeRef(node);
    } catch {
      handle.setNodeRef(null);
    }
    return () => handle.setNodeRef(null);
  }, [editor, id, handle.setNodeRef]);
  return children(handle);
}
/** dnd-kit owns touch activation, cancellation, auto-scroll and gesture listeners.
 * BetterEditor only maps a drop to validated document operations. Text keeps native touch behavior. */
export function TouchBlockDrag({
  editor,
  id,
  onActiveChange,
  children,
}: {
  editor: Editor;
  id: string;
  onActiveChange: (active: boolean) => void;
  children: (handle: Handle) => ReactNode;
}) {
  const ids = useRef<string[]>([]);
  const point = useRef<Point | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const line = useRef<BlockDropLine>(undefined);
  useLayoutEffect(() => {
    line.current ??= new BlockDropLine();
    if (drop)
      line.current.show(editor.view, drop.target.element, drop.target.after);
    else line.current.hide();
  }, [drop, editor]);
  useLayoutEffect(() => () => line.current?.hide(), []);
  const sensors = useSensors(useSensor(FingerSensor, { point }));
  const resolve = () => {
    const current = point.current;
    if (!current) return null;
    try {
      return destination(editor, ids.current, current.x, current.y);
    } catch {
      return null;
    }
  };
  return (
    <DndContext
      sensors={sensors}
      onDragStart={() => {
        editor.view.dragging = null;
        onActiveChange(true);
        const selected = selectedBlocks(editor.state).map((block) => block.id);
        ids.current = selected.includes(id) ? selected : [id];
        setDrop(resolve());
      }}
      onDragMove={() => setDrop(resolve())}
      onDragCancel={() => {
        point.current = null;
        editor.view.dragging = null;
        ids.current = [];
        setDrop(null);
        onActiveChange(false);
      }}
      onDragEnd={() => {
        const target = resolve();
        point.current = null;
        editor.view.dragging = null;
        onActiveChange(false);
        const moving = ids.current;
        ids.current = [];
        setDrop(null);
        if (
          !target ||
          !moving.length ||
          editor.isDestroyed ||
          !editor.isEditable
        )
          return;
        try {
          let afterId = target.afterId;
          const operations = moving.map((id) => {
            const operation = {
              afterId,
              id,
              parentId: target.parentId,
              type: "move" as const,
            };
            afterId = id;
            return operation;
          });
          editor.view.dispatch(
            closeEditorHistory(
              editBlocks(editor.state.tr, operations, moving[0]),
            ).scrollIntoView(),
          );
          editor.view.dispatch(closeEditorHistory(editor.state.tr));
        } catch {
          /* A concurrent removal or invalid destination cancels the gesture. */
        }
      }}
      accessibility={{
        announcements: {
          onDragCancel: () => "Block move cancelled.",
          onDragEnd: () => "Block move finished.",
          onDragOver: () => undefined,
          onDragStart: () => "Moving selected blocks.",
        },
        screenReaderInstructions: {
          draggable:
            "Drag the block handle to move. Use the block menu to move without dragging.",
        },
      }}
    >
      <DraggableHandle editor={editor} id={id}>
        {children}
      </DraggableHandle>
    </DndContext>
  );
}
