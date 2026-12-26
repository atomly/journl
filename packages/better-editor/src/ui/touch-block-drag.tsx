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
import {
  type ReactNode,
  type TouchEvent as ReactTouchEvent,
  type RefObject,
  useEffect,
  useRef,
} from "react";
import { flushSync } from "react-dom";
import {
  cancelBlockDrag,
  dropBlockDrag,
  moveBlockDrag,
  startBlockDrag,
} from "../engine/block-drag";
import { blockAt } from "../engine/identity";

export const BLOCK_DRAG_DISTANCE = 6;

type Point = { x: number; y: number };
type FingerOptions = {
  point: RefObject<Point | null>;
  /** The finger moved to `point`. */
  follow: () => void;
};

/**
 * Reports one finger that drags a handle.
 *
 * dnd-kit's `TouchSensor` clears the page's selection, which loses the caret.
 * Its updates can also arrive after a quick release or the next tap, so this
 * one applies them at once and calls `follow` for each.
 */
class FingerSensor implements SensorInstance {
  static activators: Activators<FingerOptions> = [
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
    options: { follow, point },
  }: SensorProps<FingerOptions>) {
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
      follow();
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
/**
 * Reports a finger that drags the handle of a block. dnd-kit owns the gesture
 * and scrolls the page. `block-drag` decides where the block lands.
 */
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
  const point = useRef<Point | null>(null);
  const follow = () => moveBlockDrag(editor, point.current ?? undefined);
  const sensors = useSensors(useSensor(FingerSensor, { follow, point }));
  return (
    <DndContext
      sensors={sensors}
      onDragStart={() => {
        onActiveChange(true);
        startBlockDrag(editor, id);
        follow();
      }}
      // The page also scrolls under a finger that rests near its edge.
      onDragMove={follow}
      onDragCancel={() => {
        cancelBlockDrag(editor);
        onActiveChange(false);
      }}
      onDragEnd={() => {
        dropBlockDrag(editor);
        onActiveChange(false);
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
