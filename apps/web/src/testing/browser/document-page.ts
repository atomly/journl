import { randomUUID } from "node:crypto";
import type { DocumentBlock } from "@acme/document";
import { type CDPSession, expect, type Page } from "@playwright/test";
import { writeToDocument } from "./document-writer";

type Place = readonly [name: string, offset: number];

/** Open a new page that has these blocks and nothing else. */
export async function openPageWith(
  page: Page,
  blocks: readonly DocumentBlock[],
) {
  const response = await page.request.post("/api/trpc/pages.create", {
    data: { json: { title: "Keys" } },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { id, document_id: documentId } = (await response.json()).result.data
    .json;
  // Every block of every page has its own ID. A test calls them by a name.
  const ids = new Map<string, string>();
  const withOwnId = (block: DocumentBlock): DocumentBlock => {
    const own = randomUUID();
    ids.set(block.id, own);
    return {
      ...block,
      id: own,
      ...(block.children ? { children: block.children.map(withOwnId) } : {}),
    };
  };
  const written = blocks.map(withOwnId);
  await writeToDocument(page.request, documentId, ([empty]) => {
    if (!empty) throw new Error("A new page has one empty line");
    return [
      ...written.map((block, index) => ({
        afterId: written[index - 1]?.id ?? empty.id,
        block,
        parentId: null,
        type: "insert" as const,
      })),
      { id: empty.id, type: "remove" },
    ];
  });
  await page.goto(`/pages/${id}`);
  const note = new OpenPage(page, ids);
  await expect.poll(() => note.outline()).toHaveLength(ids.size);
  return note;
}

class OpenPage {
  readonly editor;

  constructor(
    private readonly page: Page,
    private readonly ids: ReadonlyMap<string, string>,
  ) {
    this.editor = page.getByRole("textbox", {
      exact: true,
      name: "Document editor",
    });
  }

  block(name: string) {
    return this.editor.locator(`[data-block-id="${this.ids.get(name)}"]`);
  }

  /** What a block says, without the blocks inside it. */
  body(name: string) {
    return this.block(name).locator("[data-better-editor-body]").first();
  }

  /** Every block as "type: text", with two spaces for each block it is in. */
  outline() {
    return this.editor
      .locator("[data-better-editor-body]")
      .evaluateAll((bodies) =>
        bodies.map((body) => {
          let spaces = "";
          const block = body.closest("[data-block-id]");
          let outer = block?.parentElement?.closest("[data-block-id]");
          while (outer) {
            spaces += "  ";
            outer = outer.parentElement?.closest("[data-block-id]");
          }
          const type = body.getAttribute("data-better-editor-body");
          return `${spaces}${type}: ${body.textContent}`;
        }),
      );
  }

  /** Put the cursor in the text of a block, or select the text up to `to`. */
  async selectText(from: Place, to: Place = from) {
    await this.body(from[0]).click();
    const end = await this.body(to[0]).elementHandle();
    await this.body(from[0]).evaluate(
      (start, { end, from, to }) => {
        const place = (text: Element, offset: number) => {
          const node = document
            .createTreeWalker(text, NodeFilter.SHOW_TEXT)
            .nextNode();
          return { node: node ?? text, offset: node ? offset : 0 };
        };
        if (!(end instanceof Element)) throw new Error("The block is gone");
        const [anchor, focus] = [place(start, from), place(end, to)];
        window
          .getSelection()
          ?.setBaseAndExtent(
            anchor.node,
            anchor.offset,
            focus.node,
            focus.offset,
          );
      },
      { end, from: from[1], to: to[1] },
    );
  }

  /** Drag a box around blocks, which selects each of them as a whole. */
  async selectBlocks(first: string, last: string) {
    const [area, top, bottom] = await Promise.all([
      this.editor.boundingBox(),
      this.block(first).boundingBox(),
      this.block(last).boundingBox(),
    ]);
    if (!area || !top || !bottom) throw new Error("A block is not on screen");
    const { mouse } = this.page;
    await mouse.move(area.x + area.width - 8, top.y + 10);
    await mouse.down();
    await mouse.move(bottom.x + 20, bottom.y + bottom.height / 2, { steps: 8 });
    await mouse.up();
    await expect(this.block(last)).toHaveAttribute("data-block-selected");
  }
}

/**
 * Write like an input method for Japanese, or like the keyboard of a phone.
 *
 * Only Chromium can do this in a test.
 */
export class InputMethod {
  private constructor(private readonly session: CDPSession) {}

  static async open(page: Page) {
    return new InputMethod(await page.context().newCDPSession(page));
  }

  /** Show a word that isn't finished. An empty one removes it. */
  async compose(text: string, cursor = text.length) {
    await this.key();
    await this.session.send("Input.imeSetComposition", {
      selectionEnd: cursor,
      selectionStart: cursor,
      text,
    });
  }

  /** Finish the word. */
  async accept(text: string) {
    await this.key();
    await this.session.send("Input.insertText", { text });
  }

  /** What a page hears of a key that an input method uses. */
  private key() {
    return this.session.send("Input.dispatchKeyEvent", {
      key: "Process",
      type: "rawKeyDown",
      windowsVirtualKeyCode: 229,
    });
  }
}
