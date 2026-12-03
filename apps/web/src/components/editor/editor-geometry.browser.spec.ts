import type { Page } from "@playwright/test";
import type { Editor } from "@tiptap/core";
import { fixtureId } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

test.use({ journalPagination: true });

async function createPage(page: Page) {
  await page.goto("/journal");
  const create = page.getByRole("button", { exact: true, name: "New page" });
  if (!(await create.isVisible()))
    await page
      .getByRole("button", { exact: true, name: "Toggle Sidebar" })
      .first()
      .click();
  await create.click();
  await expect(page).toHaveURL(/\/pages\//, { timeout: 60000 });
  await page.keyboard.press("Escape");
}

test("numbered markers stay on one line at double-digit boundaries and dividers align with their handles", async ({
  page,
}, info) => {
  await createPage(page);
  const editor = page.locator(".better-editor-tiptap");
  await expect(editor).toBeVisible();
  await editor.evaluate((root) => {
    const instance = (root as HTMLElement & { editor: Editor }).editor;
    instance.commands.setContent({
      content: [
        ...Array.from({ length: 16 }, (_, i) => ({
          attrs: { id: crypto.randomUUID() },
          content: [
            {
              attrs: { props: { start: i + 1 } },
              content: [{ text: String(i + 1), type: "text" }],
              type: "numberedListItem",
            },
          ],
          type: "betterEditorBlock",
        })),
        {
          attrs: { id: crypto.randomUUID() },
          content: [{ type: "divider" }],
          type: "betterEditorBlock",
        },
      ],
      type: "doc",
    });
  });
  await editor.evaluate((root) => {
    root.style.fontSize = "32px";
    root.style.lineHeight = "48px";
  });
  const markers = await editor
    .locator('[data-better-editor-body="numberedListItem"]')
    .evaluateAll((rows) =>
      rows.map((row) => {
        const style = getComputedStyle(row, "::before");
        return {
          content: style.content,
          height: Number.parseFloat(style.height),
          line: Number.parseFloat(style.lineHeight),
        };
      }),
    );
  expect(markers).toHaveLength(16);
  for (const marker of markers) {
    expect(marker.content.replace(/["\s]/g, "")).toMatch(/\d+\./);
    expect(marker.height).toBeLessThanOrEqual(marker.line + 1);
  }
  const divider = editor.locator('[data-better-editor-body="divider"]');
  await divider.scrollIntoViewIfNeeded();
  if (info.project.name === "mobile-webkit") await divider.tap();
  else await divider.hover();
  const handle = page.getByRole("button", {
    exact: true,
    name: "Block actions",
  });
  await expect(handle).toBeVisible();
  await expect
    .poll(async () => {
      const grip = await handle.boundingBox();
      const line = await divider.locator("hr").boundingBox();
      return grip && line
        ? Math.abs(grip.y + grip.height / 2 - line.y - line.height / 2)
        : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(2);
});

test("native code drag preserves block count when ProseMirror loses transient drag state", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Native mouse drag");
  await createPage(page);
  const editor = page.locator(".better-editor-tiptap");
  await expect(editor).toBeVisible();
  const ids = await editor.evaluate((root) => {
    const codeId = crypto.randomUUID();
    const targetId = crypto.randomUUID();
    const instance = (root as HTMLElement & { editor: Editor }).editor;
    instance.commands.setContent({
      content: [
        {
          attrs: { id: codeId },
          content: [
            {
              attrs: { props: { language: "javascript" } },
              content: [{ text: "console.log('once');", type: "text" }],
              type: "codeBlock",
            },
          ],
          type: "betterEditorBlock",
        },
        {
          attrs: { id: targetId },
          content: [
            {
              content: [{ text: "Drag below this block", type: "text" }],
              type: "paragraph",
            },
          ],
          type: "betterEditorBlock",
        },
      ],
      type: "doc",
    });
    return { codeId, targetId };
  });
  const code = editor.locator(`[data-block-id="${ids.codeId}"]`);
  const target = editor.locator(`[data-block-id="${ids.targetId}"]`);
  for (let pass = 0; pass < 4; pass++) {
    await code.locator("pre").hover();
    const handle = page.getByRole("button", {
      exact: true,
      name: "Block actions",
    });
    // Hover changes the owned row before Floating UI finishes positioning its
    // shared handle. Wait for the code header, not the previous row's geometry.
    await expect
      .poll(async () => {
        const grip = await handle.boundingBox();
        const header = await code.getByRole("combobox").boundingBox();
        return grip && header
          ? Math.abs(grip.y + grip.height / 2 - header.y - header.height / 2)
          : Number.POSITIVE_INFINITY;
      })
      .toBeLessThan(2);
    const grip = await handle.boundingBox();
    const destination = await target.boundingBox();
    if (!grip || !destination) throw new Error("Missing drag geometry");
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    // Prove every alternating gesture starts from the original code identity.
    expect(
      await editor.evaluate((root) => {
        const instance = (root as HTMLElement & { editor: Editor }).editor;
        return instance.state.doc.nodeAt(instance.state.selection.from)?.attrs
          .id;
      }),
    ).toBe(ids.codeId);
    await page.mouse.move(
      grip.x + grip.width / 2 + 12,
      grip.y + grip.height / 2,
      { steps: 4 },
    );
    await editor.evaluate((root) => {
      (root as HTMLElement & { editor: Editor }).editor.view.dragging = null;
    });
    await expect(
      page.locator('[data-better-editor-toolbar-mode="floating"]'),
    ).toHaveCount(0);
    const y =
      pass % 2 === 0
        ? destination.y + destination.height - 1
        : destination.y + 1;
    await page.mouse.move(destination.x + 80, y, { steps: 12 });
    await page.mouse.up();
    await expect(editor.locator(":scope > [data-block-id]")).toHaveCount(2);
    await expect(
      editor.locator(":scope > [data-block-id]").last(),
    ).toHaveAttribute(
      "data-block-id",
      pass % 2 === 0 ? ids.codeId : ids.targetId,
    );
    await expect(code).toHaveCount(1);
  }
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
  await page.reload();
  await expect(editor.locator(":scope > [data-block-id]")).toHaveCount(2);
  await expect(editor.locator(`[data-block-id="${ids.codeId}"]`)).toHaveCount(
    1,
  );
});

test("mobile toolbar does not move the editor heading during initialization", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile-webkit", "Mobile toolbar layout");
  await page.addInitScript(() => {
    const samples: { top: number; ready: boolean }[] = [];
    Object.assign(window, { editorLoadingSamples: samples });
    // Observe real mount/hydration changes without removing or replacing controls.
    const observer = new MutationObserver(() => {
      const shell = document.querySelector(".journl-document-editor");
      const heading = shell?.querySelector("[data-editor-heading]");
      if (!shell || !heading || samples.length >= 100) return;
      const ready = Boolean(shell.querySelector('[role="toolbar"]'));
      const top =
        heading.getBoundingClientRect().top - shell.getBoundingClientRect().top;
      if (
        !samples.some((sample) => sample.ready === ready && sample.top === top)
      )
        samples.push({ ready, top });
      if (ready) observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.goto(`/pages/${fixtureId(980)}`);
  await expect(
    page.getByRole("toolbar", { name: "Editor controls" }),
  ).toBeVisible();
  const samples = await page.evaluate(
    () =>
      (
        window as typeof window & {
          editorLoadingSamples: { top: number; ready: boolean }[];
        }
      ).editorLoadingSamples,
  );
  // Require both phases so a missed initialization cannot silently pass.
  expect(samples.some((sample) => !sample.ready)).toBe(true);
  expect(samples.some((sample) => sample.ready)).toBe(true);
  const positions = samples.map((sample) => sample.top);
  expect(
    Math.max(...positions) - Math.min(...positions),
    JSON.stringify(samples),
  ).toBeLessThan(1);
  await page
    .locator(".better-editor-tiptap > [data-block-id]")
    .last()
    .scrollIntoViewIfNeeded();
  await expect(
    page.getByRole("toolbar", { name: "Editor controls" }),
  ).toBeInViewport();
});

test("mobile toolbar puts link actions after formatting", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile-webkit", "Mobile toolbar order");
  await page.goto(`/pages/${fixtureId(980)}`);
  const toolbar = page
    .locator('[data-better-editor-toolbar-mode="sticky"]')
    .first();
  await expect(toolbar).toBeVisible();
  const labels = await toolbar
    .locator("button")
    .evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute("aria-label")),
    );
  expect(labels.slice(-2)).toEqual(["Copy block link", "Insert link"]);
});
