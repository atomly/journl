import type { EditorView } from "@tiptap/pm/view";

/**
 * The line that shows where dragged blocks will land. Touch and mouse drags
 * share it, so both show the same place for the same drop.
 *
 * It lies inside the editor's positioned parent instead of the window. Safari
 * moves the window when the keyboard opens, and a fixed line would then miss
 * its block. Inside the editor it also follows the page while it scrolls.
 */
export class BlockDropLine {
  private element: HTMLElement | undefined;

  /**
   * Draw the line above or below a block.
   *
   * @param block - The block's element, including its nested blocks.
   * @param after - Draw it below the block. That is also below its nested
   *   blocks, because a block dropped after it lands there.
   */
  show(view: EditorView, block: HTMLElement, after: boolean): void {
    const host = view.dom.offsetParent ?? view.dom.ownerDocument.body;
    const row = block.querySelector("[data-better-editor-body]") ?? block;
    const { left, top, width } = row.getBoundingClientRect();
    const y = after ? lastRow(block).getBoundingClientRect().bottom : top;
    const origin = host.getBoundingClientRect();
    if (!this.element) {
      this.element = view.dom.ownerDocument.createElement("div");
      this.element.className = "better-editor-block-drop-indicator";
      this.element.setAttribute("aria-hidden", "true");
    }
    if (this.element.parentElement !== host) host.append(this.element);
    Object.assign(this.element.style, {
      left: `${left - origin.left - host.clientLeft + host.scrollLeft}px`,
      top: `${y - origin.top - host.clientTop + host.scrollTop}px`,
      width: `${width}px`,
    });
  }

  hide(): void {
    this.element?.remove();
    this.element = undefined;
  }
}

/** The lowest visible row of a block and its nested blocks. */
function lastRow(block: HTMLElement): Element {
  const rows = [...block.querySelectorAll("[data-better-editor-body]")];
  return (
    rows.reverse().find((row) => row.getBoundingClientRect().height > 0) ??
    block
  );
}
