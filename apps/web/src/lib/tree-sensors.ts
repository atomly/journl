import {
  MouseSensor,
  type SensorInstance,
  type SensorProps,
  TouchSensor,
} from "@dnd-kit/core";
import type { TouchEvent as ReactTouchEvent } from "react";
import { pointOf } from "~/lib/pointer";

function canStartTreeDrag(target: EventTarget | null) {
  if (!(target instanceof Element)) {
    return false;
  }

  const control = target.closest(
    "button, a, input, textarea, select, [contenteditable=true], [draggable=true]",
  );
  return !control || control.hasAttribute("data-tree-drag-handle");
}

export class TreeMouseSensor extends MouseSensor {
  static activators = MouseSensor.activators.map((activator) => ({
    ...activator,
    handler: (...args: Parameters<typeof activator.handler>) =>
      canStartTreeDrag(args[0].nativeEvent.target) &&
      activator.handler(...args),
  }));
}

type HoldOptions = {
  /** How long a finger holds a row before it can drag it, in milliseconds. */
  delay: number;
  /** A finger that moves further than this in the meantime doesn't hold it. */
  tolerance: number;
};

/**
 * Drags a row that a finger holds.
 *
 * It listens at the window, before the drawer around the list does. The drawer
 * keeps a finger that goes down for itself, and then dnd-kit's own `TouchSensor`
 * never hears that the row was pulled down with it, or that it has to move.
 */
export class TreeTouchSensor implements SensorInstance {
  static activators = [
    {
      eventName: "onTouchStart" as const,
      handler: ({ nativeEvent }: ReactTouchEvent) =>
        nativeEvent.touches.length === 1 &&
        canStartTreeDrag(nativeEvent.target),
    },
  ];
  static setup = TouchSensor.setup;
  autoScrollEnabled = true;

  constructor(props: SensorProps<HoldOptions>) {
    const { active, event, options } = props;
    const from = pointOf(event);
    if (!from || !(event instanceof TouchEvent)) return;
    const finger = event.touches[0]?.identifier;
    const listening = new AbortController();
    let held = false;

    const clearSelection = () => getSelection()?.removeAllRanges();
    const finish = (tell: () => void) => {
      clearTimeout(hold);
      listening.abort();
      if (!held) props.onAbort(active);
      tell();
    };
    const cancel = () => finish(props.onCancel);
    const lift = (lifted: Event) => {
      if (!(lifted instanceof TouchEvent)) return;
      // Another finger can come and go. Only the one that holds the row drops it.
      for (const { identifier } of lifted.changedTouches)
        if (identifier === finger) finish(props.onEnd);
    };
    const move = (moved: Event) => {
      const at = pointOf(moved);
      if (!at) return;
      if (held) {
        moved.preventDefault();
        moved.stopPropagation();
        props.onMove(at);
      } else if (Math.hypot(at.x - from.x, at.y - from.y) > options.tolerance)
        cancel();
    };
    const hold = setTimeout(() => {
      held = true;
      clearSelection();
      props.onStart(from);
    }, options.delay);

    const listener = { capture: true, signal: listening.signal };
    // A row that is gone, because the list changed, only hears its own finger.
    for (const place of [window, event.target]) {
      place?.addEventListener("touchmove", move, {
        ...listener,
        passive: false,
      });
      place?.addEventListener("touchend", lift, listener);
      place?.addEventListener("touchcancel", cancel, listener);
    }
    window.addEventListener("resize", cancel, listener);
    window.addEventListener("contextmenu", (e) => e.preventDefault(), listener);
    document.addEventListener("visibilitychange", cancel, listener);
    document.addEventListener(
      "selectionchange",
      () => held && clearSelection(),
      listener,
    );
    document.addEventListener(
      "keydown",
      (key) => key.code === "Escape" && cancel(),
      listener,
    );
  }
}
