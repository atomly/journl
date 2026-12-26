let touch: boolean | undefined;
let press = "mouse";
const readers = new Set<() => void>();
const listeners = new Set<(event: PointerEvent | FocusEvent) => void>();
const events = [
  "pointerdown",
  "pointermove",
  "pointerup",
  "pointercancel",
  "focusin",
] as const;

function hear(event: PointerEvent | FocusEvent) {
  if ("pointerType" in event) follow(event);
  for (const listener of [...listeners]) listener(event);
}

function follow({ pointerType, target, type }: PointerEvent) {
  if (type === "pointerdown") press = pointerType;
  if (pointerType !== "touch" && pointerType !== "mouse") return;
  // A button that goes away or moves during its own press gets no click.
  if (target instanceof Element && target.closest("[data-tiptap-controls]"))
    return;
  const next = pointerType === "touch";
  if (next === isTouch()) return;
  touch = next;
  for (const notify of [...readers]) notify();
}

/**
 * Whether the person points with a finger. The last finger or mouse decides
 * it, and a pen doesn't count. Before the first one, it is what the device is
 * made for.
 */
export function isTouch(): boolean {
  if (typeof window === "undefined") return false;
  touch ??= Boolean(window.matchMedia?.("(pointer: coarse)").matches);
  return touch;
}

/** What the last press was made with: `mouse`, `touch` or `pen`. */
export const lastPress = () => press;

/**
 * Hear pointers and focus anywhere on the page. All editors share one set of
 * listeners, which goes away with the last of them.
 *
 * @returns A function that stops listening.
 */
export function onPagePointer(
  listener: (event: PointerEvent | FocusEvent) => void,
): () => void {
  // Before the controls and the editor, which act on what this finds.
  if (!listeners.size)
    for (const name of events) document.addEventListener(name, hear, true);
  listeners.add(listener);
  return () => {
    if (!listeners.delete(listener) || listeners.size) return;
    for (const name of events) document.removeEventListener(name, hear, true);
  };
}

/** Hear that `isTouch` changed. Returns a function that stops listening. */
export function onTouchChange(notify: () => void): () => void {
  readers.add(notify);
  const stop = onPagePointer(() => {});
  return () => {
    readers.delete(notify);
    stop();
  };
}
