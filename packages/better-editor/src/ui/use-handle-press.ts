import { type Editor, isMacOS } from "@tiptap/core";
import { useEffect, useEffectEvent, useState } from "react";
import {
  blockDrag,
  cancelBlockDrag,
  dropBlockDrag,
  moveBlockDrag,
  startBlockDrag,
} from "../engine/block-drag";
import { showDragPicture } from "./drag-picture";
import { scrollNearEdge, scrollParent } from "./scroll-near-edge";

const copies = (event: PointerEvent | KeyboardEvent) =>
  isMacOS() ? event.altKey : event.ctrlKey;

/** How far a mouse or a finger moves before a press becomes a drag. */
const DRAG_DISTANCE = 6;

type HandlePress = {
  /** The block that the handle is beside. */
  id: string;
  pointerId: number;
  x: number;
  y: number;
};

/**
 * Follow one press on the handle of a block: a tap, or a drag of the block.
 * A mouse and a finger work the same. `block-drag` decides where it lands.
 *
 * Hold the copy key (Option on a Mac, otherwise Ctrl) to drop a copy. Escape,
 * a second finger or anything else that interrupts the press cancels it.
 *
 * @returns The press, if there is one, and a function that starts or abandons it.
 */
export function useHandlePress(
  editor: Editor,
  listeners: { onDrag: () => void; onTap: () => void },
) {
  const [press, setPress] = useState<HandlePress>();
  const onDrag = useEffectEvent(listeners.onDrag);
  const onTap = useEffectEvent(listeners.onTap);
  useEffect(() => {
    if (!press) return;
    const listening = new AbortController();
    const options = { capture: true, signal: listening.signal };
    const scroller = scrollParent(editor.view.dom);
    let point: { x: number; y: number } | undefined;
    let copy = false;
    let picture: ReturnType<typeof showDragPicture> | undefined;
    const end = () => setPress(undefined);
    const follow = () => {
      if (!point) return;
      scrollNearEdge(scroller, point.y);
      moveBlockDrag(editor, point, { copy });
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== press.pointerId) return;
      const { clientX: x, clientY: y } = event;
      if (!point) {
        if (Math.hypot(x - press.x, y - press.y) <= DRAG_DISTANCE) return;
        if (!startBlockDrag(editor, press.id)) return end();
        onDrag();
        // A finger covers it, and needs only the line.
        const first = blockDrag(editor)?.ids[0];
        if (first && event.pointerType !== "touch")
          picture = showDragPicture(editor, first);
      }
      point = { x, y };
      picture?.move(point);
      copy = copies(event);
      follow();
    };
    const release = (event: PointerEvent) => {
      if (event.pointerId !== press.pointerId) return;
      if (point) {
        dropBlockDrag(editor);
        // A finger leaves the keyboard of the phone as it is.
        if (event.pointerType !== "touch") editor.view.focus();
      } else if (event.button === 0) onTap();
      end();
    };
    const interrupt = (event: PointerEvent) => {
      if (event.pointerId === press.pointerId) end();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") end();
      else if (!point) return;
      copy = copies(event);
      follow();
      // The note has the focus, and must not hear what is typed during a drag.
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("pointermove", move, options);
    document.addEventListener("pointerup", release, options);
    document.addEventListener("pointercancel", interrupt, options);
    document.addEventListener("lostpointercapture", interrupt, options);
    // A second finger, wherever it is.
    document.addEventListener("pointerdown", end, options);
    document.addEventListener("keydown", key, options);
    document.addEventListener("keyup", key, options);
    // Scrolling near an edge goes on by itself: each step causes the next one.
    document.addEventListener("scroll", follow, options);
    document.addEventListener("visibilitychange", end, options);
    window.addEventListener("resize", end, options);
    // A long press with a finger opens a menu.
    window.addEventListener("contextmenu", (event) => event.preventDefault(), {
      signal: listening.signal,
    });
    return () => {
      listening.abort();
      picture?.remove();
      if (!editor.isDestroyed) cancelBlockDrag(editor);
    };
  }, [editor, press]);
  return [press, setPress] as const;
}
