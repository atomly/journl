type Extent = { top: number; bottom: number };

const px = (length: string) => Number.parseFloat(length) || 0;

/** Whether a background shows where it begins and ends. */
const isBox = (element: Element) =>
  !/^(transparent|rgba\(.*, 0\)|.*\/ 0\))$/.test(
    getComputedStyle(element).backgroundColor,
  );

/**
 * Where a block begins and ends on screen, together with the blocks inside it.
 * That is what moves when someone drags it.
 *
 * A block that is drawn as a box, such as a callout or one with a background
 * color, is as tall as that box. Any other one is as tall as its content.
 */
export function blockExtent(block: HTMLElement): Extent {
  const content = block.querySelector(":scope > [data-better-editor-content]");
  const body =
    block.querySelector<HTMLElement>("[data-better-editor-body]") ?? block;
  const box = [block, content].find((part) => part && isBox(part));
  if (box) return box.getBoundingClientRect();
  const { bottom, top } = body.getBoundingClientRect();
  const { paddingBottom, paddingTop } = getComputedStyle(body);
  const own = isBox(body)
    ? { bottom, top }
    : { bottom: bottom - px(paddingBottom), top: top + px(paddingTop) };
  const last = [
    ...(content?.querySelectorAll<HTMLElement>(
      ":scope > [data-better-editor-children] > [data-block-id]",
    ) ?? []),
  ].at(-1);
  // Inside a closed toggle, nothing is drawn.
  return last?.getClientRects().length
    ? { bottom: blockExtent(last).bottom, top: own.top }
    : own;
}
