export type Point = { x: number; y: number };

/** Where a mouse or the first finger is, for listeners that serve both. */
export function pointOf(event: Event): Point | undefined {
  const at =
    "touches" in event && event instanceof TouchEvent
      ? event.touches[0]
      : event instanceof MouseEvent
        ? event
        : undefined;
  return at && { x: at.clientX, y: at.clientY };
}

/**
 * Ignore the click that ends a drag. Browsers send it when the pointer is let
 * go over what it picked up, and it would open the page that was dragged.
 *
 * Call it when the drag starts. Not every drag ends in a click, so the next
 * press ends the wait. A click from the keyboard always counts.
 */
export function ignoreClickAfterDrag() {
  const waiting = new AbortController();
  const options = { capture: true, signal: waiting.signal };
  window.addEventListener(
    "click",
    (event) => {
      if (event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
      waiting.abort();
    },
    options,
  );
  for (const press of ["mousedown", "touchstart"])
    window.addEventListener(press, () => waiting.abort(), options);
}
