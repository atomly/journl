import { randomUUID } from "node:crypto";
import type { DocumentBlock } from "@acme/document";
import type { Page } from "@playwright/test";
import { browserFixture, fixtureId } from "~/testing/browser/data";
import {
  documentOf,
  saveBlocks,
  savedIds,
} from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";
import {
  blockHandle,
  lines,
  pageEditor,
  saveStatus,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

/** Open a new page that already has these blocks. */
async function openPageWith(page: Page, blocks: DocumentBlock[]) {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  await saveBlocks(page, await documentOf(page), blocks);
  await page.reload();
}

test("numbered markers stay on one line at double-digit boundaries and dividers align with their handles", async ({
  page,
}, info) => {
  await openPageWith(page, [
    ...Array.from({ length: 16 }, (_, index) => ({
      content: String(index + 1),
      id: randomUUID(),
      props: { start: index + 1 },
      type: "numberedListItem" as const,
    })),
    { id: randomUUID(), type: "divider" },
  ]);
  const editor = pageEditor(page);
  await expect(lines(editor)).toHaveCount(16);
  await editor.evaluate((root) => {
    root.style.fontSize = "32px";
    root.style.lineHeight = "48px";
  });
  const markers = await lines(editor).evaluateAll((rows) =>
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
  const divider = editor.getByRole("separator");
  await divider.scrollIntoViewIfNeeded();
  if (info.project.name === "mobile-webkit") await divider.tap();
  else await divider.hover();
  const handle = blockHandle(page);
  await expect(handle).toBeVisible();
  await expect
    .poll(async () => {
      const grip = await handle.boundingBox();
      const line = await divider.boundingBox();
      return grip && line
        ? Math.abs(grip.y + grip.height / 2 - line.y - line.height / 2)
        : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(2);
});

test("dragging a code block keeps every block when the browser ends the drag early", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Native mouse drag");
  const [code, below] = ["console.log('once');", "Drag below this block"];
  const [codeId, belowId] = [randomUUID(), randomUUID()];
  await openPageWith(page, [
    {
      content: code,
      id: codeId,
      props: { language: "javascript" },
      type: "codeBlock",
    },
    { content: below, id: belowId, type: "paragraph" },
  ]);
  const editor = pageEditor(page);
  const source = editor.locator("pre");
  const target = editor.getByText(below, { exact: true });
  const language = editor.getByRole("combobox", { name: "Code language" });
  const handle = blockHandle(page);
  for (let pass = 0; pass < 4; pass++) {
    await source.hover();
    // Hover changes the owned row before Floating UI finishes positioning its
    // shared handle. Wait until it is beside the code, with its header.
    await expect
      .poll(async () => {
        const grip = await handle.boundingBox();
        const header = await language.boundingBox();
        const text = await source.boundingBox();
        return Boolean(
          grip &&
            header &&
            text &&
            grip.y <= header.y &&
            grip.y + grip.height >= text.y + text.height,
        );
      })
      .toBe(true);
    const grip = await handle.boundingBox();
    const destination = await target.boundingBox();
    if (!grip || !destination) throw new Error("Missing drag geometry");
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      grip.x + grip.width / 2 + 12,
      grip.y + grip.height / 2,
      { steps: 4 },
    );
    // The editor element hears of the end before the drop, while the drag goes
    // on. The drop must still move the block, and must not add a copy of it.
    await editor.evaluate(async (element) => {
      element.dispatchEvent(new DragEvent("dragend"));
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    await expect(
      page.getByRole("toolbar", { name: "Editor controls" }),
    ).toBeHidden();
    const y =
      pass % 2 === 0
        ? destination.y + destination.height - 1
        : destination.y + 1;
    await page.mouse.move(destination.x + 80, y, { steps: 12 });
    await page.mouse.up();
    // The code block moves each time, so the handle took the right one.
    await expect(lines(editor)).toHaveText(
      pass % 2 === 0 ? [below, code] : [code, below],
    );
    await expect
      .poll(() => savedIds(page))
      .toEqual(pass % 2 === 0 ? [belowId, codeId] : [codeId, belowId]);
  }
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(lines(editor)).toHaveText([code, below]);
});

test("mobile toolbar does not move the editor heading during initialization", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile-webkit", "Mobile toolbar layout");
  // Record the heading on every change, from the loading skeleton to the toolbar.
  await page.addInitScript(() => {
    const samples: { loading: boolean; top: number }[] = [];
    Object.assign(window, { headingSamples: samples });
    new MutationObserver(() => {
      const heading = document.querySelector("[data-editor-heading]");
      if (!heading) return;
      const loading = !heading.closest(".journl-document-editor");
      const { top } = heading.getBoundingClientRect();
      const last = samples.at(-1);
      if (last?.loading !== loading || last.top !== top)
        samples.push({ loading, top });
    }).observe(document, { childList: true, subtree: true });
  });
  const samples = () =>
    page.evaluate(
      () =>
        (
          window as typeof window & {
            headingSamples: { loading: boolean; top: number }[];
          }
        ).headingSamples,
    );
  // The page arrives with a loading skeleton. The editor's code replaces it.
  await page.goto(`${home}/pages/${fixtureId(980)}`);
  await expect(
    page.getByRole("toolbar", { name: "Editor controls" }),
  ).toBeVisible();
  const all = await samples();
  const loadingTop = all.filter((sample) => sample.loading).at(-1)?.top;
  expect(loadingTop).toBeDefined();
  const mounted = all.filter((sample) => !sample.loading);
  expect(mounted.length).toBeGreaterThan(0);
  for (const { top } of mounted)
    expect(
      Math.abs(top - Number(loadingTop)),
      JSON.stringify(mounted),
    ).toBeLessThan(1);
  await lines(pageEditor(page)).last().scrollIntoViewIfNeeded();
  await expect(
    page.getByRole("toolbar", { name: "Editor controls" }),
  ).toBeInViewport();
});
