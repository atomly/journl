/**
 * The block at a height of the editor. It asks the browser, so the cost
 * doesn't grow with the document.
 *
 * @param target What is under the pointer, if the event tells it.
 */
export function blockBodyAtPointer(
  root: HTMLElement,
  target: Element | undefined,
  clientY: number,
): HTMLElement | undefined {
  const ownedBody = (element: Element) => {
    const body = element.closest<HTMLElement>("[data-better-editor-body]");
    return body?.closest(".better-editor-tiptap") === root ? body : undefined;
  };
  const direct = target && ownedBody(target);
  if (direct) return direct;
  const bounds = root.getBoundingClientRect();
  // Non-body hits include padding inside the editor, not only the outer gutter.
  // Sample the rightmost content pixel so nested indentation cannot hide the row.
  const paddingRight =
    Number.parseFloat(
      root.ownerDocument.defaultView?.getComputedStyle(root).paddingRight ??
        "0",
    ) || 0;
  const x = Math.max(bounds.left + 1, bounds.right - paddingRight - 1);
  for (const element of root.ownerDocument.elementsFromPoint(x, clientY)) {
    const body = ownedBody(element) ?? bodyInBox(element, clientY);
    if (body?.closest(".better-editor-tiptap") === root) return body;
  }
  return undefined;
}

/** The blocks inside a callout end before its box does. */
function bodyInBox(element: Element, clientY: number) {
  if (!element.matches("[data-better-editor-children]")) return;
  for (const body of element.querySelectorAll<HTMLElement>(
    "[data-better-editor-body]",
  )) {
    const { bottom, top } = body.getBoundingClientRect();
    if (clientY >= top && clientY < bottom) return body;
  }
}

/**
 * Where a block begins, from its body. A wide table scrolls sideways, but the
 * frame around it doesn't.
 */
export const leftEdge = (body: Element) =>
  (body.closest(".better-editor-table-wrapper") ?? body).getBoundingClientRect()
    .left;
