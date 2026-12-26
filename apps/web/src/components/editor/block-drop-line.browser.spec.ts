import type { CDPSession, Locator, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { block, openNote } from "~/testing/browser/document-writer";
import {
  createPageFromSidebar,
  expect,
  test,
} from "~/testing/browser/fixtures";
import {
  blockHandle,
  caretLine,
  expectDropLine,
  expectHandleBeside,
  expectNoDropLine,
  lines,
  pageEditor,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

/** The rows from top to bottom, with their edges on screen. */
const layout = (editor: Locator) =>
  lines(editor).evaluateAll((bodies) =>
    bodies.map((body) => {
      const { bottom, left, top } = body.getBoundingClientRect();
      return { bottom, left, text: body.textContent ?? "", top };
    }),
  );

type Drag = {
  /** Bring up the handle of a row. */
  reach(row: Locator): Promise<void>;
  start(x: number, y: number): Promise<void>;
  move(x: number, y: number): Promise<void>;
  drop(): Promise<void>;
};

function mouseDrag(page: Page): Drag {
  return {
    drop: () => page.mouse.up(),
    async move(x, y) {
      await page.mouse.move(x, y, { steps: 5 });
      // Browsers report the place of a native drag from the second move on it.
      await page.mouse.move(x + 1, y);
    },
    reach: (row) => row.hover(),
    async start(x, y) {
      await page.mouse.move(x, y);
      await page.mouse.down();
    },
  };
}

function touchDrag(session: CDPSession): Drag {
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    session.send("Input.dispatchTouchEvent", {
      touchPoints: type === "touchEnd" ? [] : [{ id: 1, x, y }],
      type,
    });
  return {
    async drop() {
      await send("touchEnd");
    },
    async move(x, y) {
      await send("touchMove", x, y);
    },
    async reach(row) {
      const box = await row.boundingBox();
      if (!box) throw new Error("The row is not on the page");
      await send("touchStart", box.x + 20, box.y + box.height / 2);
      await send("touchEnd");
    },
    async start(x, y) {
      await send("touchStart", x, y);
      await send("touchMove", x + 16, y + 16);
    },
  };
}

for (const input of ["mouse", "touch", "touch with a shifted window"] as const)
  test(`the line shows where a dragged block lands (${input})`, async ({
    page,
    context,
  }, info) => {
    test.skip(
      info.project.name !== "desktop-chromium",
      "Native mouse drags, and trusted touch input through CDP",
    );
    const touch = input !== "mouse";
    await page.setViewportSize({ height: 720, width: touch ? 390 : 1280 });
    await page.goto(`${home}/journal`);
    await createPageFromSidebar(page);
    const editor = pageEditor(page);
    await editor.fill("Parent");
    for (const [text, key] of [
      ["First child", "Tab"],
      ["Second child", ""],
      ["After", "Shift+Tab"],
      ["Moving", ""],
    ] as const) {
      await page.keyboard.press("Enter");
      if (key) await page.keyboard.press(key);
      await page.keyboard.insertText(text);
    }
    const start = await layout(editor);
    expect(start.map((row) => row.text)).toEqual([
      "Parent",
      "First child",
      "Second child",
      "After",
      "Moving",
    ]);

    let drag = mouseDrag(page);
    if (touch) {
      const session = await context.newCDPSession(page);
      await session.send("Emulation.setTouchEmulationEnabled", {
        enabled: true,
        maxTouchPoints: 1,
      });
      drag = touchDrag(session);
    }
    // Safari moves the window under an open keyboard. Fixed elements then start
    // somewhere else than the coordinates of touches and rows, as they do here.
    if (input === "touch with a shifted window")
      await page.evaluate(() => {
        document.body.style.transform = "translateY(8px)";
      });

    const handle = blockHandle(page);
    const moving = editor.getByText("Moving", { exact: true });
    for (const target of ["Parent", "First child", "Second child", "After"])
      for (const half of [0.25, 0.75]) {
        await test.step(`${target}, ${half < 0.5 ? "upper" : "lower"} half`, async () => {
          await drag.reach(moving);
          await expect
            .poll(async () => {
              const grip = await handle.boundingBox();
              const row = await moving.boundingBox();
              if (!grip || !row) return false;
              const center = grip.y + grip.height / 2;
              return center > row.y && center < row.y + row.height;
            })
            .toBe(true);
          const grip = await handle.boundingBox();
          const before = await layout(editor);
          const row = before.find(({ text }) => text === target);
          if (!grip || !row) throw new Error("Missing drag geometry");
          await drag.start(grip.x + grip.width / 2, grip.y + grip.height / 2);
          await drag.move(
            row.left + 60,
            row.top + (row.bottom - row.top) * half,
          );
          const line = await expectDropLine(page);
          await drag.drop();

          await expectNoDropLine(page);
          const after = await layout(editor);
          const at = after.findIndex(({ text }) => text === "Moving");
          // The same neighbors, where they were while the line was showing.
          const edge = (index: number, side: "bottom" | "top") =>
            before.find(({ text }) => text === after[index]?.text)?.[side];
          const center = line.y + line.height / 2;
          const above = edge(at - 1, "bottom");
          const below = edge(at + 1, "top");
          if (above !== undefined)
            expect.soft(center).toBeGreaterThanOrEqual(above - 2);
          if (below !== undefined)
            expect.soft(center).toBeLessThanOrEqual(below + 2);
          // It starts at the level the block lands on.
          expect
            .soft(Math.abs(line.x - (after[at]?.left ?? 0)))
            .toBeLessThanOrEqual(2);

          if (
            after.map(({ text }) => text).join() !==
              before.map(({ text }) => text).join() ||
            after[at]?.left !== before.at(-1)?.left
          ) {
            await editor.focus();
            await page.keyboard.press("ControlOrMeta+z");
          }
          await expect
            .poll(async () => (await layout(editor)).map(({ text }) => text))
            .toEqual(start.map(({ text }) => text));
        });
      }
  });

test("after a touch drag the caret stays with the block, and the handle follows the next tap", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Trusted touch input through CDP",
  );
  await page.setViewportSize({ height: 720, width: 390 });
  await page.goto(`${home}/journal`);
  await createPageFromSidebar(page);
  const editor = pageEditor(page);
  // The first block is off the screen, like in any longer note.
  await editor.fill("Row 0");
  for (let index = 1; index < 30; index++) {
    await page.keyboard.press("Enter");
    await page.keyboard.insertText(`Row ${index}`);
  }
  const row = (text: string) => editor.getByText(text, { exact: true });
  await expect(row("Row 0")).not.toBeInViewport();
  const session = await context.newCDPSession(page);
  await session.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 1,
  });
  const drag = touchDrag(session);
  const handle = blockHandle(page);
  const beside = (text: string) =>
    expect
      .poll(async () => {
        const grip = await handle.boundingBox();
        const box = await row(text).boundingBox();
        if (!grip || !box) return false;
        const center = grip.y + grip.height / 2;
        return center > box.y && center < box.y + box.height;
      })
      .toBe(true);

  const move = async (text: string, after: string) => {
    const grip = await handle.boundingBox();
    const target = await row(after).boundingBox();
    if (!grip || !target) throw new Error("Missing drag geometry");
    await drag.start(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await drag.move(target.x + 60, target.y + target.height * 0.75);
    await expectDropLine(page);
    await drag.drop();
    await expectNoDropLine(page);
    const texts = (await layout(editor)).map((block) => block.text);
    expect(texts[texts.indexOf(after) + 1]).toBe(text);
    return texts;
  };
  const caret = () => caretLine(editor);

  // Near the top or bottom edge the page scrolls during a drag, so these rows are
  // in the middle of the screen.
  await drag.reach(row("Row 18"));
  await beside("Row 18");
  await move("Row 18", "Row 15");
  await expect.poll(caret).toBe("Row 18");

  await drag.reach(row("Row 20"));
  await beside("Row 20");
  await expect(handle).toBeVisible();
  // The second drag moves this block only.
  const before = (await layout(editor)).map((block) => block.text);
  const moved = await move("Row 20", "Row 16");
  await expect.poll(caret).toBe("Row 20");
  const others = (texts: string[]) => texts.filter((text) => text !== "Row 20");
  expect(others(moved)).toEqual(others(before));
});

test.describe("with a mouse", () => {
  test.use({
    hasTouch: false,
    isMobile: false,
    viewport: { height: 900, width: 1440 },
  });

  test("a block dropped outside of the note stays in the note", async ({
    page,
  }) => {
    const editor = await openNote(page, [
      block("paragraph", "Buy soil"),
      block("paragraph", "Water the basil"),
    ]);
    const basil = lines(editor).nth(1);
    const message = page.getByPlaceholder("Ask anything...");
    await basil.hover();
    await expectHandleBeside(basil);
    const grip = await blockHandle(page).boundingBox();
    const field = await message.boundingBox();
    if (!grip || !field) throw new Error("Missing drag geometry");
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(field.x + 40, field.y + field.height / 2, {
      steps: 8,
    });
    await page.mouse.move(field.x + 41, field.y + field.height / 2);
    await expectNoDropLine(page);
    await page.mouse.up();
    await expect(message).toHaveValue("Water the basil");
    await expect(lines(editor)).toHaveText(["Buy soil", "Water the basil"]);
    await page.reload();
    await expect(lines(editor)).toHaveText(["Buy soil", "Water the basil"]);
  });
});
