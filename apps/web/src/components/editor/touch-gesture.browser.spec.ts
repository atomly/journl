import type { CDPSession } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { savedIds } from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  expect,
  refuseSaves,
  test,
} from "~/testing/browser/fixtures";
import {
  blockAction,
  blockHandle,
  dropLines,
  expectDropLine,
  expectHandleBeside,
  expectNoDropLine,
  lines,
  pageEditor,
  saveStatus,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });
test.beforeEach(async ({ page }) => {
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
});

async function finger(
  session: CDPSession,
  type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
  x = 0,
  y = 0,
) {
  await session.send("Input.dispatchTouchEvent", {
    touchPoints:
      type === "touchEnd" || type === "touchCancel" ? [] : [{ id: 1, x, y }],
    type,
  });
}

for (const width of [390, 1024]) {
  test(`trusted touch at ${width}px moves once, closes actions, and never creates a native copy`, async ({
    page,
    context,
  }, info) => {
    test.skip(
      info.project.name !== "desktop-chromium",
      "CDP provides trusted touch input; WebKit has separate touch acceptance",
    );
    await page.setViewportSize({ height: 720, width });
    if (width === 1024) {
      // Tablet chat occupies the content stage; dismiss it before editing.
      await page
        .getByRole("button", { exact: true, name: "Close assistant" })
        .click();
      await expect(page.locator("[data-app-container]")).not.toHaveAttribute(
        "inert",
        "",
      );
    }
    const editor = pageEditor(page);
    await editor.fill("Alpha");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("Beta");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("Gamma");
    const rows = lines(editor);
    await expect(rows).toHaveText(["Alpha", "Beta", "Gamma"]);
    await expect.poll(async () => (await savedIds(page)).length).toBe(3);
    const ids = await savedIds(page);
    const session = await context.newCDPSession(page);
    await session.send("Emulation.setTouchEmulationEnabled", {
      enabled: true,
      maxTouchPoints: 2,
    });
    // Check touch typing before dragging. After a cancelled drag, dnd-kit
    // still clears the browser selection while suppressing the trailing click.
    const handle = blockHandle(page);
    const firstRow = rows.first();
    await firstRow.scrollIntoViewIfNeeded();
    const line = await firstRow.boundingBox();
    if (!line) throw new Error("Missing first paragraph");
    await finger(
      session,
      "touchStart",
      line.x + line.width / 2,
      line.y + line.height / 2,
    );
    await finger(session, "touchEnd");
    await expect(handle).toBeVisible();
    await expect
      .poll(() =>
        firstRow.evaluate((row) => {
          const caret = row.ownerDocument.getSelection();
          return (
            caret?.isCollapsed &&
            row.contains(caret.anchorNode) &&
            caret.anchorOffset === row.textContent.length
          );
        }),
      )
      .toBe(true);
    await page.keyboard.insertText("!");
    await expect(rows).toHaveText(["Alpha!", "Beta", "Gamma"]);
    await expect(
      page.getByRole("button", { exact: true, name: "Add block" }),
    ).toHaveCount(0);
    await page.keyboard.press("Backspace");
    await expect(rows).toHaveText(["Alpha", "Beta", "Gamma"]);
    await page.setViewportSize({ height: 520, width });
    await expect(handle).toBeVisible();
    await page.setViewportSize({ height: 720, width });

    // A second contact cancels the gesture regardless of which finger lifts first.
    for (const releaseOriginal of [false, true]) {
      await rows.first().scrollIntoViewIfNeeded();
      const row = await rows.first().boundingBox();
      if (!row) throw new Error("Missing touch source");
      await finger(session, "touchStart", row.x + 20, row.y + 12);
      await finger(session, "touchEnd");
      await expectHandleBeside(rows.first());
      await handle.scrollIntoViewIfNeeded();
      const box = await handle.boundingBox();
      const last = await rows.last().boundingBox();
      if (!box || !last) throw new Error("Missing cancellation geometry");
      const first = {
        id: 1,
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
      };
      await session.send("Input.dispatchTouchEvent", {
        touchPoints: [first],
        type: "touchStart",
      });
      await finger(session, "touchMove", first.x + 16, first.y + 16);
      await expect(handle).toHaveAttribute("aria-pressed", "true");
      first.x = last.x + 30;
      first.y = last.y + last.height - 2;
      await finger(session, "touchMove", first.x, first.y);
      await expectDropLine(page);
      const second = { id: 2, x: first.x + 30, y: first.y };
      await session.send("Input.dispatchTouchEvent", {
        touchPoints: [first, second],
        type: "touchStart",
      });
      await expectNoDropLine(page);
      await session.send("Input.dispatchTouchEvent", {
        touchPoints: [releaseOriginal ? second : first],
        type: "touchEnd",
      });
      await finger(session, "touchEnd");
      await expect(rows).toHaveText(["Alpha", "Beta", "Gamma"]);
      await expect.poll(() => savedIds(page)).toEqual(ids);
    }
    const source = await rows.first().boundingBox();
    if (!source) throw new Error("Missing source paragraph");
    await finger(session, "touchStart", source.x + 20, source.y + 12);
    await finger(session, "touchEnd");
    await expectHandleBeside(rows.first());
    await handle.scrollIntoViewIfNeeded();
    let grip = await handle.boundingBox();
    if (!grip) throw new Error("Missing touch handle");
    await finger(
      session,
      "touchStart",
      grip.x + grip.width / 2,
      grip.y + grip.height / 2,
    );
    await finger(session, "touchEnd");
    const duplicate = blockAction(page, "Duplicate block");
    await expect(duplicate).toBeVisible();
    await handle.scrollIntoViewIfNeeded();
    grip = await handle.boundingBox();
    const target = await rows.last().boundingBox();
    if (!grip || !target) throw new Error("Missing touch drag geometry");
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    await finger(session, "touchStart", x, y);
    await finger(session, "touchMove", x + 16, y + 16);
    await expect(handle).toHaveAttribute("aria-pressed", "true");
    await expect(duplicate).toBeHidden();
    // A native drag may start before the browser reports the cancellation. It
    // must be cancelled, and hold nothing that a drop could copy.
    expect(
      await handle.evaluate((element) => {
        const event = new DragEvent("dragstart", {
          bubbles: true,
          cancelable: true,
          dataTransfer: new DataTransfer(),
        });
        const started = element.dispatchEvent(event);
        return { copied: event.dataTransfer?.types, started };
      }),
    ).toEqual({ copied: [], started: false });
    await finger(
      session,
      "touchMove",
      target.x + 30,
      target.y + target.height - 2,
    );
    await expectDropLine(page);
    await finger(session, "touchEnd");
    await expect(rows).toHaveText(["Beta", "Gamma", "Alpha"]);
    await expect.poll(() => savedIds(page)).toEqual([ids[1], ids[2], ids[0]]);
    // Reopen with a new touch gesture even while trailing clicks are suppressed.
    await expect(duplicate).toBeHidden();
    await expectHandleBeside(rows.last());
    await handle.scrollIntoViewIfNeeded();
    const releasedHandle = await handle.boundingBox();
    if (!releasedHandle) throw new Error("Missing block handle after drop");
    await finger(
      session,
      "touchStart",
      releasedHandle.x + releasedHandle.width / 2,
      releasedHandle.y + releasedHandle.height / 2,
    );
    await finger(session, "touchEnd");
    await expect(duplicate).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(rows).toHaveCount(3);
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(rows).toHaveText(["Alpha", "Beta", "Gamma"]);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(rows).toHaveText(["Beta", "Gamma", "Alpha"]);
    await expect(saveStatus(page)).toContainText("Saved");
    await page.reload();
    await expect(rows).toHaveText(["Beta", "Gamma", "Alpha"]);
    await expect.poll(() => savedIds(page)).toEqual([ids[1], ids[2], ids[0]]);
  });
}

test("touch auto-scroll keeps the destination under the finger and preserves every block", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "CDP trusted touch input",
  );
  await page.setViewportSize({ height: 720, width: 390 });
  const editor = pageEditor(page);
  await editor.fill("Line 0");
  for (let i = 1; i < 30; i++) {
    await page.keyboard.press("Enter");
    await page.keyboard.insertText(`Line ${i}`);
  }
  const rows = lines(editor);
  await expect(rows).toHaveCount(30);
  await expect.poll(async () => (await savedIds(page)).length).toBe(30);
  const ids = await savedIds(page);
  await rows.first().scrollIntoViewIfNeeded();
  const session = await context.newCDPSession(page);
  await session.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 1,
  });
  const first = await rows.first().boundingBox();
  if (!first) throw new Error("Missing first row");
  await finger(session, "touchStart", first.x + 20, first.y + 12);
  await finger(session, "touchEnd");
  const handle = blockHandle(page);
  await expectHandleBeside(rows.first());
  await handle.scrollIntoViewIfNeeded();
  const grip = await handle.boundingBox();
  if (!grip) throw new Error("Missing drag handle");
  const scroller = await editor.evaluateHandle((element) => {
    for (
      let parent = element.parentElement;
      parent;
      parent = parent.parentElement
    ) {
      if (
        parent.scrollHeight > parent.clientHeight &&
        /auto|scroll/.test(getComputedStyle(parent).overflowY)
      )
        return parent;
    }
    throw new Error("Missing editor scroll container");
  });
  const initial = await scroller.evaluate((element) => element.scrollTop);
  const bounds = await scroller.evaluate((element) =>
    element.getBoundingClientRect().toJSON(),
  );
  await finger(
    session,
    "touchStart",
    grip.x + grip.width / 2,
    grip.y + grip.height / 2,
  );
  await finger(
    session,
    "touchMove",
    grip.x + grip.width / 2 + 16,
    grip.y + grip.height / 2 + 16,
  );
  await expect(handle).toHaveAttribute("aria-pressed", "true");
  await finger(
    session,
    "touchMove",
    first.x + 30,
    Math.min(700, bounds.bottom - 12),
  );
  await expect
    .poll(() => scroller.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(initial + 80);
  const y = Math.max(
    bounds.top + 40,
    (bounds.top + Math.min(bounds.bottom, 720)) / 2,
  );
  await finger(session, "touchMove", first.x + 30, y);
  await expectDropLine(page);
  await expect
    .poll(async () =>
      Math.abs(((await dropLines(page))[0]?.y ?? Number.POSITIVE_INFINITY) - y),
    )
    .toBeLessThan(35);
  const destination = await rows.evaluateAll((nodes, y) => {
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (y >= rect.top && y <= rect.bottom)
        return {
          after: y >= rect.top + rect.height / 2,
          index: nodes.indexOf(node),
        };
    }
    return null;
  }, y);
  const destinationId = ids[destination?.index ?? -1];
  if (!destination || !destinationId)
    throw new Error("Missing row under touch destination");
  const expected = ids.slice(1);
  expected.splice(
    expected.indexOf(destinationId) + Number(destination.after),
    0,
    ids[0] ?? "",
  );
  await finger(session, "touchEnd");
  await expect(rows).toHaveCount(30);
  await expect.poll(async () => (await savedIds(page))[0]).not.toBe(ids[0]);
  const moved = await savedIds(page);
  expect([...moved].sort()).toEqual([...ids].sort());
  expect(moved).toEqual(expected);
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rows.first()).toHaveText("Line 0");
  await expect.poll(() => savedIds(page)).toEqual(ids);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(rows).toHaveCount(30);
  await expect.poll(() => savedIds(page)).toEqual(moved);
});

test("a quick closed-menu drag and cancellation leave no popup or stuck handle", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "CDP trusted touch input",
  );
  await page.setViewportSize({ height: 720, width: 390 });
  const editor = pageEditor(page);
  await editor.fill("Alpha");
  for (const text of ["Beta", "Gamma"]) {
    await page.keyboard.press("Enter");
    await page.keyboard.insertText(text);
  }
  const rows = lines(editor);
  await expect.poll(async () => (await savedIds(page)).length).toBe(3);
  const ids = await savedIds(page);
  const session = await context.newCDPSession(page);
  await session.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 1,
  });
  const source = await rows.first().boundingBox();
  if (!source) throw new Error("Missing source");
  await finger(session, "touchStart", source.x + 20, source.y + 12);
  await finger(session, "touchEnd");
  const handle = blockHandle(page);
  await expectHandleBeside(rows.first());
  await handle.scrollIntoViewIfNeeded();
  let grip = await handle.boundingBox();
  const last = await rows.last().boundingBox();
  if (!grip || !last) throw new Error("Missing drag geometry");
  await expect(blockAction(page, "Duplicate block")).toHaveCount(0);
  await finger(
    session,
    "touchStart",
    grip.x + grip.width / 2,
    grip.y + grip.height / 2,
  );
  // One delivered move, immediate release: no activation/frame/guide wait.
  await finger(session, "touchMove", last.x + 30, last.y + last.height - 2);
  await finger(session, "touchEnd");
  await expect(rows).toHaveText(["Beta", "Gamma", "Alpha"]);
  await expect(blockAction(page, "Duplicate block")).toHaveCount(0);
  await expect.poll(() => savedIds(page)).toEqual([ids[1], ids[2], ids[0]]);
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rows).toHaveText(["Alpha", "Beta", "Gamma"]);
  await expectHandleBeside(rows.first());
  await handle.scrollIntoViewIfNeeded();
  grip = await handle.boundingBox();
  if (!grip) throw new Error("Missing cancellation grip");
  const x = grip.x + grip.width / 2;
  const y = grip.y + grip.height / 2;
  await finger(session, "touchStart", x, y);
  await finger(session, "touchMove", x + 16, y + 16);
  await finger(session, "touchCancel");
  await expect(rows).toHaveText(["Alpha", "Beta", "Gamma"]);
  await expect(handle).not.toHaveAttribute("aria-pressed", "true");
  await handle.scrollIntoViewIfNeeded();
  grip = await handle.boundingBox();
  if (!grip) throw new Error("Missing menu grip after cancellation");
  await finger(
    session,
    "touchStart",
    grip.x + grip.width / 2,
    grip.y + grip.height / 2,
  );
  await finger(session, "touchEnd");
  await expect(blockAction(page, "Duplicate block")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(rows).toHaveText(["Alpha", "Beta", "Gamma"]);
  await expect.poll(() => savedIds(page)).toEqual(ids);
});

test("a swipe beside a long block scrolls the page, and one on its dots drags the block", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "CDP trusted touch input",
  );
  await page.setViewportSize({ height: 720, width: 390 });
  const editor = pageEditor(page);
  await editor.fill("A long line. ".repeat(400));
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("After");
  const long = lines(editor).first();
  const session = await context.newCDPSession(page);
  await session.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 1,
  });
  await long.evaluate((line) => line.scrollIntoView({ block: "start" }));
  const text = await long.boundingBox();
  if (!text) throw new Error("Missing block");
  await finger(session, "touchStart", text.x + 60, 400);
  await finger(session, "touchEnd");
  const handle = blockHandle(page);
  // It was beside the last line, far below the screen.
  await expectHandleBeside(long);
  const dots = await handle.locator("svg").boundingBox();
  if (!dots) throw new Error("Missing dots");
  const top = async () => (await long.boundingBox())?.y ?? 0;
  const swipe = async (from: number) => {
    const x = dots.x + dots.width / 2;
    await finger(session, "touchStart", x, from);
    for (let step = 1; step <= 10; step++)
      await finger(session, "touchMove", x, from - step * 12);
  };
  const start = await top();
  await swipe(dots.y + dots.height / 2 - 100);
  await expect(handle).not.toHaveAttribute("aria-pressed", "true");
  await finger(session, "touchEnd");
  await expect.poll(async () => start - (await top())).toBeGreaterThan(80);

  // The dots stayed where they were on the screen.
  await expect
    .poll(async () => (await handle.locator("svg").boundingBox())?.y)
    .toBeCloseTo(dots.y, 0);
  await swipe(dots.y + dots.height / 2);
  await expect(handle).toHaveAttribute("aria-pressed", "true");
  await finger(session, "touchCancel");
});

test("the toolbar scrolls by touch while the note can't be edited", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "CDP provides trusted touch input",
  );
  await page.setViewportSize({ height: 720, width: 390 });
  const editor = pageEditor(page);
  await editor.fill("Alpha");
  await expect(saveStatus(page)).toContainText("Saved");
  const session = await context.newCDPSession(page);
  await session.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 1,
  });
  await refuseSaves(page);
  await editor.press("End");
  await page.keyboard.type(" and more");
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Review my edits first" }).click();
  await expect(dialog).toBeHidden();

  const toolbar = page.getByRole("toolbar", { name: "Editor controls" });
  // The buttons still can't change a note that can't be edited.
  await expect(
    page.locator("[inert]").getByRole("button", { exact: true, name: "Bold" }),
  ).toHaveCount(1);
  const box = await toolbar.boundingBox();
  if (!box) throw new Error("Missing toolbar");
  const y = box.y + box.height / 2;
  const start = box.x + box.width - 40;
  await finger(session, "touchStart", start, y);
  for (let step = 1; step <= 10; step++)
    await finger(session, "touchMove", start - step * 15, y);
  await finger(session, "touchEnd", start - 150, y);
  await expect
    .poll(() => toolbar.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(50);
});
