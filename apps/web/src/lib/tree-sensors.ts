import { MouseSensor, TouchSensor } from "@dnd-kit/core";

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

export class TreeTouchSensor extends TouchSensor {
  static activators = TouchSensor.activators.map((activator) => ({
    ...activator,
    handler: (...args: Parameters<typeof activator.handler>) =>
      canStartTreeDrag(args[0].nativeEvent.target) &&
      activator.handler(...args),
  }));
}
