/** The page scrolls while the pointer is this close to its top or bottom edge. */
const SCROLL_EDGE = 48;
/** The fastest that the page scrolls, in pixels per frame. */
const SCROLL_SPEED = 16;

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

/** Scroll when the pointer is near an edge. Returns whether anything moved. */
export function scrollNearEdge(scroller: Element, y: number) {
  const page = scroller === document.scrollingElement;
  const rect = scroller.getBoundingClientRect();
  const top = page ? 0 : rect.top;
  const bottom = page ? window.innerHeight : rect.bottom;
  const past = Math.max(0, y - bottom + SCROLL_EDGE);
  const before = Math.max(0, top + SCROLL_EDGE - y);
  const step = ((past - before) / SCROLL_EDGE) * SCROLL_SPEED;
  const previous = scroller.scrollTop;
  scroller.scrollTop += Math.max(-SCROLL_SPEED, Math.min(SCROLL_SPEED, step));
  return scroller.scrollTop !== previous;
}
