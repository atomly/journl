import type { Locator } from "@playwright/test";
import {
  block,
  createNote,
  openNote,
  pointsTo,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  blockBar,
  blockHandle,
  expectHandleBeside,
} from "~/testing/browser/writing";

/** The blocks, and the parts of them, that draw a line around themselves. */
const framed = (editor: Locator) =>
  editor.evaluate((note) => {
    const probe = document.createElement("i");
    probe.style.color = "var(--ring)";
    note.parentElement?.append(probe);
    const ring = getComputedStyle(probe).color;
    probe.remove();
    return [...note.querySelectorAll<HTMLElement>("*")]
      .filter((part) => {
        const { borderTopColor, borderTopWidth, boxShadow, outlineStyle } =
          getComputedStyle(part);
        return (
          outlineStyle !== "none" ||
          boxShadow !== "none" ||
          (Number.parseFloat(borderTopWidth) > 0 && borderTopColor === ring)
        );
      })
      .map((part) => part.dataset.blockType ?? part.localName);
  });

for (const type of ["referenceCard", "contentEmbed"] as const)
  test(`a selected ${type} has the color of a selection, and no line`, async ({
    page,
    isMobile,
  }) => {
    const { documentId } = await createNote(page, "The lake");
    const editor = await openNote(page, [
      block("paragraph", "Before"),
      block(type, undefined, { props: pointsTo({ documentId }) }),
      block("paragraph", "After"),
    ]);
    const card = editor
      .locator(type === "referenceCard" ? "article" : "section")
      .first();
    await expect(card).toContainText("The lake");
    const selected = editor.locator(
      `[data-block-type="${type}"][data-selected]`,
    );
    const corner = { position: { x: 2, y: 20 } };
    if (!isMobile) {
      await card.click(corner);
      await expect(selected).toHaveCount(1);
      await expect.poll(() => framed(editor)).toEqual([]);
      await editor.getByText("After").click();
      await expect(selected).toHaveCount(0);
      await card.hover(corner);
      await expectHandleBeside(card);
      await blockHandle(page).click();
      await expect(page.getByRole("menu")).toBeVisible();
      await expect(selected).toHaveCount(1);
      await expect.poll(() => framed(editor)).toEqual([]);
      return;
    }
    await card.tap(corner);
    await expectHandleBeside(card);
    await blockHandle(page).tap();
    await expect(blockBar(page)).toBeVisible();
    await expect(selected).toHaveCount(1);
    await expect.poll(() => framed(editor)).toEqual([]);
  });
