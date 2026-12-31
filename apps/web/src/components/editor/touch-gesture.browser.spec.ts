import type { CDPSession, Locator } from "@playwright/test";
import { block, openNote, savedIds } from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  blockAction,
  blockHandle,
  dropLines,
  expectDropLine,
  expectHandleBeside,
  expectNoDropLine,
  lines,
  saveStatus,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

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

test("a finger drags a block by its dots, and scrolls the page beside them", {
  tag: "@computer",
}, async ({ context, page }) => {
  await page.setViewportSize({ height: 720, width: 390 });
  const editor = await openNote(page, [
    ...["Alpha", "Beta", "Gamma"].map((text) => block("paragraph", text)),
    block("paragraph", "A long line. ".repeat(400)),
  ]);
  const rows = lines(editor);
  const ids = await savedIds(page);
  const session = await context.newCDPSession(page);
  await session.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 2,
  });
  const handle = blockHandle(page);
  const duplicate = blockAction(page, "Duplicate block");
  const middleOf = async (target: Locator) => {
    const box = await target.boundingBox();
    if (!box) throw new Error("Nothing to touch");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const tap = async (target: Locator) => {
    const { x, y } = await middleOf(target);
    await finger(session, "touchStart", x, y);
    await finger(session, "touchEnd");
  };
  /** Take the first block to the end of the third one. */
  const dragDown = async () => {
    const { x, y } = await middleOf(handle);
    const end = await rows.nth(2).boundingBox();
    if (!end) throw new Error("Nowhere to go");
    await finger(session, "touchStart", x, y);
    await finger(session, "touchMove", x + 16, y + 16);
    await expect(handle).toHaveAttribute("aria-pressed", "true");
    const to = { x: end.x + 30, y: end.y + end.height - 2 };
    await finger(session, "touchMove", to.x, to.y);
    await expectDropLine(page);
    return to;
  };
  const expectStart = (...start: string[]) =>
    expect
      .poll(async () => (await rows.allTextContents()).slice(0, 3))
      .toEqual(start);

  await tap(rows.first());
  await expectHandleBeside(rows.first());
  await page.keyboard.type("!");
  await expect(rows.first()).toHaveText("Alpha!");

  // A second finger ends a drag, and nothing moves.
  const first = { id: 1, ...(await dragDown()) };
  const second = { ...first, id: 2, x: first.x + 30 };
  await session.send("Input.dispatchTouchEvent", {
    touchPoints: [first, second],
    type: "touchStart",
  });
  await expectNoDropLine(page);
  await finger(session, "touchEnd");
  await expectStart("Alpha!", "Beta", "Gamma");

  // A tap opens the actions, and a drag closes them.
  await tap(rows.first());
  await expectHandleBeside(rows.first());
  await tap(handle);
  await expect(duplicate).toBeVisible();
  await dragDown();
  await expect(duplicate).toBeHidden();
  await finger(session, "touchEnd");
  await expectStart("Beta", "Gamma", "Alpha!");
  await expectHandleBeside(rows.nth(2));
  await tap(handle);
  await expect(duplicate).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(duplicate).toBeHidden();
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expectStart("Alpha!", "Beta", "Gamma");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expectStart("Beta", "Gamma", "Alpha!");
  await expect(saveStatus(page)).toContainText("Saved");
  // It is the same block, not a copy.
  expect(await savedIds(page)).toEqual([ids[1], ids[2], ids[0], ids[3]]);

  // Beside a long block, only its dots drag it.
  const long = rows.last();
  await page.mouse.move(200, 400);
  await page.mouse.wheel(0, 500);
  await expect.poll(async () => (await long.boundingBox())?.y).toBeLessThan(0);
  await finger(session, "touchStart", 200, 400);
  await finger(session, "touchEnd");
  const top = async () => (await long.boundingBox())?.y ?? 0;
  // The block is higher than the screen, so any place would be beside it.
  await expect
    .poll(async () =>
      Math.abs(((await handle.boundingBox())?.y ?? 0) - (await top())),
    )
    .toBeLessThan(30);
  const dots = await middleOf(handle.locator("svg"));
  const swipeUp = async (from: number) => {
    await finger(session, "touchStart", dots.x, from);
    for (let step = 1; step <= 10; step++)
      await finger(session, "touchMove", dots.x, from - step * 12);
  };
  const before = await top();
  await swipeUp(dots.y - 100);
  await expect(handle).not.toHaveAttribute("aria-pressed", "true");
  await finger(session, "touchEnd");
  await expect.poll(async () => before - (await top())).toBeGreaterThan(80);
  // The middle of the block is below the screen, so its dots stay at the edge.
  await expect
    .poll(async () => (await middleOf(handle.locator("svg"))).y)
    .toBeCloseTo(dots.y, 0);
  await swipeUp(dots.y);
  await expect(handle).toHaveAttribute("aria-pressed", "true");
  await finger(session, "touchCancel");
});

test("touch auto-scroll keeps the destination under the finger and preserves every block", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "CDP trusted touch input",
  );
  await page.setViewportSize({ height: 720, width: 390 });
  const editor = await openNote(
    page,
    Array.from({ length: 30 }, (_, index) =>
      block("paragraph", `Line ${index}`),
    ),
  );
  const rows = lines(editor);
  await expect(rows).toHaveCount(30);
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
