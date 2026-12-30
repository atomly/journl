/** The page scrolls while the pointer is this close to its top or bottom edge. */
const SCROLL_EDGE = 48;
/** The fastest that the page scrolls, in pixels per millisecond. */
const SCROLL_SPEED = 0.96;
/** After a longer pause than this, the page goes on and doesn't catch up. */
const LONGEST_FRAME = 200;

/** The nearest element around this one that scrolls, or else the page. */
export function scrollParent(element: Element): Element {
  for (let node = element.parentElement; node; node = node.parentElement)
    if (
      /auto|scroll/.test(getComputedStyle(node).overflowY) &&
      node.scrollHeight > node.clientHeight
    )
      return node;
  return document.scrollingElement ?? document.documentElement;
}

/** How fast to scroll for a pointer at this height. Negative is up. */
function speedAt(scroller: Element, y: number) {
  const page = scroller === document.scrollingElement;
  const rect = scroller.getBoundingClientRect();
  const top = page ? 0 : rect.top;
  const bottom = page ? window.innerHeight : rect.bottom;
  const past = Math.max(0, y - bottom + SCROLL_EDGE);
  const before = Math.max(0, top + SCROLL_EDGE - y);
  return (
    Math.max(-1, Math.min(1, (past - before) / SCROLL_EDGE)) * SCROLL_SPEED
  );
}

/**
 * Scroll what is around an element while the pointer is near its top or bottom
 * edge, also when the pointer rests. It is as fast on every screen, however
 * many frames that draws. Listen to `scroll` to follow it.
 *
 * @returns A function that tells where the pointer is, and one that ends it.
 */
export function scrollNearEdge(element: Element) {
  const scroller = scrollParent(element);
  let pointer = 0;
  let frame: number | undefined;
  let last: number | undefined;
  const step = (now: number) => {
    const speed = speedAt(scroller, pointer);
    if (!speed) {
      frame = last = undefined;
      return;
    }
    frame = requestAnimationFrame(step);
    last = Math.max(last ?? now, now - LONGEST_FRAME);
    // Browsers can drop a part of a pixel, so its time counts for the next one.
    const distance = Math.trunc(speed * (now - last));
    scroller.scrollTop += distance;
    last += distance / speed;
  };
  return {
    move(y: number) {
      pointer = y;
      frame ??= requestAnimationFrame(step);
    },
    stop() {
      if (frame !== undefined) cancelAnimationFrame(frame);
    },
  };
}
