import { browserFixture } from "~/testing/browser/data";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";
import {
  blockAction,
  blockHandle,
  colorOf,
  expectHandleBeside,
  expectOutline,
  frameOf,
  lines,
  pageEditor,
  placeCaretAtEnd,
  saveStatus,
  selectLines,
  settle,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

test("handle menu opens once, add picker leaves no slash, and divider needs no space", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Desktop pointer controls",
  );
  await page.goto(`${home}/journal`);
  await page.getByRole("button", { exact: true, name: "New page" }).click();
  await expect(page).toHaveURL(/\/pages\//);
  await page.keyboard.press("Escape");
  const editor = pageEditor(page);
  const body = lines(editor).first();
  await body.hover();
  await blockHandle(page).click();
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Duplicate block" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await body.hover();
  await page.getByRole("button", { exact: true, name: "Add block" }).click();
  await expect(
    page.getByRole("listbox", { name: "Block commands" }),
  ).toBeVisible();
  await expect(lines(editor)).toHaveCount(1);
  await expect(body).toHaveText("");
  await page.keyboard.press("Escape");
  await expect(body).toHaveText("");
  await editor.click();
  await editor.pressSequentially("---");
  await expect(editor.locator("hr")).toHaveCount(1);
  await editor.pressSequentially("After divider");
  await expect(lines(editor)).toHaveText("After divider");
});

test("code language picker produces visible colors and survives save/reload", async ({
  page,
}, info) => {
  const date = `1988-08-${info.project.name === "desktop-chromium" ? "26" : "29"}`;
  await page.goto(`${home}/journal/${date}`);
  const editor = journalEditor(page, date);
  await editor.pressSequentially("```javascript ");
  await editor.pressSequentially("console.log('hello world');");
  await editor.press("Enter");
  await editor.pressSequentially("const foo = 'bar';");
  const language = editor.getByRole("combobox", { name: "Code language" });
  await expect(language).toContainText("javascript");
  // Colored words are apart from the rest of the code.
  const keyword = editor.locator("pre").getByText("const", { exact: true });
  await expect(keyword).toHaveText("const");
  expect(await colorOf(keyword)).not.toBe(
    await colorOf(editor.locator("pre code")),
  );
  await language.click();
  await page.getByRole("option", { exact: true, name: "Plain text" }).click();
  await expect(keyword).toHaveCount(0);
  await language.click();
  await page.getByRole("option", { exact: true, name: "javascript" }).click();
  await expect(keyword).toHaveText("const");
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expect(language).toContainText("javascript");
  await expect(keyword).toHaveText("const");
});

test("pasting a plain multiline list creates nested list blocks", async ({
  page,
  context,
}, info) => {
  test.skip(info.project.name !== "desktop-chromium", "Desktop clipboard API");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${home}/journal/1988-08-27`);
  const editor = journalEditor(page, "1988-08-27");
  await editor.click();
  await page.evaluate(() =>
    navigator.clipboard.writeText("- First **bold**\n  - Child\n- Second"),
  );
  await editor.press("ControlOrMeta+v");
  const list = ["• First bold", "  • Child", "• Second"];
  await expectOutline(editor, list);
  await expect(editor.locator("strong")).toHaveText("bold");
  await expect(saveStatus(page)).toContainText("Saved");
  await page.reload();
  await expectOutline(editor, list);
});

test("reference selection highlights its own frame and native handles still move blocks", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Desktop drag and clipboard acceptance",
  );
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${home}/journal`);
  await page.getByRole("button", { exact: true, name: "New page" }).click();
  await expect(page).toHaveURL(/\/pages\//);
  await page.keyboard.press("Escape");
  const editor = pageEditor(page);
  await editor.click();
  await editor.pressSequentially("First");
  await editor.press("Enter");
  await editor.pressSequentially("Second");
  await editor.press("Enter");
  await editor.pressSequentially("Third");
  const rows = lines(editor);
  await rows.first().hover();
  const handle = blockHandle(page);
  await expectHandleBeside(rows.first());
  await handle.dragTo(rows.last(), { targetPosition: { x: 40, y: 22 } });
  await expect(rows.first()).not.toHaveText("First");
  await expect(saveStatus(page)).toContainText("Saved");
  const targetUrl = page.url();
  await page.getByRole("button", { exact: true, name: "New page" }).click();
  await expect(page).not.toHaveURL(targetUrl);
  await page.keyboard.press("Escape");
  await editor.click();
  await page.evaluate((url) => navigator.clipboard.writeText(url), targetUrl);
  await editor.press("ControlOrMeta+v");
  const card = editor.getByRole("article");
  await expect(card).toBeVisible();
  await placeCaretAtEnd(lines(editor).last());
  await card.hover();
  await expectHandleBeside(card);
  const unselected = await frameOf(card);
  await handle.click();
  await expect.poll(() => frameOf(card)).not.toBe(unselected);
  await page.keyboard.press("Escape");
  await card.getByRole("button", { name: "Reference actions" }).click();
  await page
    .getByRole("menu", { exact: true, name: "Reference actions" })
    .getByRole("menuitem", { exact: true, name: "Embedded content" })
    .click();
  const embed = editor.locator("section");
  await expect(embed).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await placeCaretAtEnd(lines(editor).last());
  await embed.hover();
  await expectHandleBeside(embed);
  const plainEmbed = await frameOf(embed);
  await handle.click();
  await expect.poll(() => frameOf(embed)).not.toBe(plainEmbed);
});

test("a menu opened while another menu closes stays open", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Desktop clipboard acceptance",
  );
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${home}/journal`);
  await page.getByRole("button", { exact: true, name: "New page" }).click();
  await expect(page).toHaveURL(/\/pages\//);
  const targetUrl = page.url();
  await page.getByRole("button", { exact: true, name: "New page" }).click();
  await expect(page).not.toHaveURL(targetUrl);
  await page.keyboard.press("Escape");
  const editor = pageEditor(page);
  await editor.click();
  await page.evaluate((url) => navigator.clipboard.writeText(url), targetUrl);
  await editor.press("ControlOrMeta+v");
  const card = editor.getByRole("article");
  await card.hover();
  await expectHandleBeside(card);
  await blockHandle(page).click();
  await expect(page.getByRole("menu")).toBeVisible();
  // A closing menu returns focus when its exit animation ends. Make that
  // animation long, so the next menu is already opening when it does.
  await page.addStyleTag({
    content:
      "[role=menu][data-ending-style] { transition: opacity 400ms !important; opacity: 0 !important; }",
  });
  await page.keyboard.press("Escape");
  // Taking focus back closes the new menu only some of the time, so record
  // whether the editor takes focus after the new menu's button or the new menu
  // has it. Returning focus before that, when Escape closes the first menu, is
  // expected. On a slow page it comes while the mouse is down on the button,
  // which then never has the focus.
  await editor.evaluate((element) => {
    const focus = { armed: false, taken: false };
    Object.assign(window, { editorFocus: focus });
    element.ownerDocument.addEventListener("focusin", (event) => {
      const target = event.target as Element;
      if (target.closest("[aria-label='Reference actions'], [role=menu]"))
        focus.armed = true;
      else if (target === element && focus.armed) focus.taken = true;
    });
  });
  await card.getByRole("button", { name: "Reference actions" }).click();
  const menu = page.getByRole("menu", {
    exact: true,
    name: "Reference actions",
  });
  await expect(menu).toHaveAttribute("data-open");
  // The first menu returns the focus in the redraw after it has left.
  await expect(page.locator("[role=menu][data-ending-style]")).toHaveCount(0);
  await settle(page);
  // A closing menu stays visible while it fades, so check its state instead.
  await expect(menu).toHaveAttribute("data-open", "", { timeout: 0 });
  expect(
    await page.evaluate(
      () =>
        (
          window as Window & {
            editorFocus?: { armed: boolean; taken: boolean };
          }
        ).editorFocus,
    ),
  ).toEqual({ armed: true, taken: false });
  expect(
    await menu.evaluate((element) => element.contains(document.activeElement)),
  ).toBe(true);
});

test("mobile handles stay compact and anchored through scroll and viewport resize", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile-webkit", "Touch handle acceptance");
  await page.goto(`${home}/journal/1988-08-28`);
  const editor = journalEditor(page, "1988-08-28");
  await editor.fill(
    Array.from({ length: 40 }, (_, i) => `Line ${i}`).join("\n"),
  );
  const body = lines(editor).first();
  await body.tap({ position: { x: 20, y: 12 } });
  const handle = blockHandle(page);
  const add = page.getByRole("button", { exact: true, name: "Add block" });
  const anchored = async () => {
    await expect(handle).toBeVisible();
    await expect(add).toHaveCount(0);
    await expect
      .poll(async () => {
        const grip = await handle.boundingBox();
        const row = await body.boundingBox();
        return grip && row
          ? Math.abs(grip.y - row.y)
          : Number.POSITIVE_INFINITY;
      })
      .toBeLessThanOrEqual(3.5);
    // Its dots take the finger.
    const bounds = await handle.locator("span").boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(44);
    // The margin of a phone is narrow. The handle must not cover the text.
    expect(bounds?.width).toBeGreaterThanOrEqual(20);
    const text = await body.boundingBox();
    expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(
      text?.x ?? 0,
    );
  };
  await anchored();
  // Move the real scroll ancestor, rather than synthesizing a scroll event.
  await body.evaluate((element) => {
    const top = element.getBoundingClientRect().top;
    for (
      let parent = element.parentElement;
      parent;
      parent = parent.parentElement
    ) {
      if (
        parent.scrollHeight > parent.clientHeight &&
        /auto|scroll/.test(getComputedStyle(parent).overflowY)
      ) {
        // Less than a line, so the last tap stays over the same block.
        parent.scrollTop += Math.min(16, Math.max(0, top - 100));
        break;
      }
    }
  });
  await anchored();
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("Missing mobile viewport");
  await page.setViewportSize({ height: 480, width: viewport.width });
  await anchored();
  await handle.tap();
  await expect(blockAction(page, "Duplicate block")).toBeVisible();
  await page.keyboard.press("Escape");
});

test("crossing the toolbar gap keeps the handle on its block and leaving releases it", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop-chromium",
    "Pointer corridor acceptance",
  );
  await page.goto(`${home}/journal`);
  await page.getByRole("button", { exact: true, name: "New page" }).click();
  await expect(page).toHaveURL(/\/pages\//);
  await page.keyboard.press("Escape");
  const editor = pageEditor(page);
  await editor.click();
  await editor.pressSequentially("Previous block");
  await editor.press("Enter");
  // Keep a target row visibly above the floating toolbar even when controls
  // become taller or wider. The toolbar may legitimately cover nearer rows.
  await editor.pressSequentially("Intermediate block one");
  await editor.press("Enter");
  await editor.pressSequentially("Intermediate block two");
  await editor.press("Enter");
  await editor.pressSequentially("Selected block");
  const rows = lines(editor);
  await selectLines(rows.last());
  const toolbar = page.getByRole("toolbar", { name: "Editor controls" });
  await expect(toolbar).toBeVisible();
  await rows.last().hover();
  const handle = blockHandle(page);
  const before = await handle.boundingBox();
  const target = await rows.last().boundingBox();
  const menu = await toolbar.boundingBox();
  if (!before || !target || !menu)
    throw new Error("Missing pointer corridor geometry");
  const gapStart = menu.y + menu.height;
  expect(target.y).toBeGreaterThan(gapStart);
  const x = Math.max(target.x + 8, menu.x + menu.width / 2);
  for (let y = target.y - 1; y > gapStart; y--) {
    await page.mouse.move(x, y);
    const current = await handle.boundingBox();
    expect(current?.y).toBeCloseTo(before.y, 0);
  }
  await page.getByRole("button", { exact: true, name: "More actions" }).hover();
  expect((await handle.boundingBox())?.y).toBeCloseTo(before.y, 0);
  const point = await rows.first().evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    // The More actions tooltip can cover the far edge of this row. Leave the
    // corridor through an exposed point on the same neighboring block.
    for (const x of [
      rect.left + 8,
      rect.left + rect.width / 2,
      rect.right - 4,
    ]) {
      const hit = document.elementFromPoint(x, y);
      if (hit && (hit === element || element.contains(hit))) return { x, y };
    }
    throw new Error("No exposed pointer target on the neighboring block");
  });
  // Prove this is a visible document hit, not a toolbar control covering it.
  expect(
    await rows.first().evaluate((element, point) => {
      const hit = document.elementFromPoint(point.x, point.y);
      return Boolean(hit && (hit === element || element.contains(hit)));
    }, point),
  ).toBe(true);
  await page.mouse.move(point.x, point.y);
  await expect
    .poll(async () => (await handle.boundingBox())?.y)
    .toBeLessThan(before.y - 4);
});
