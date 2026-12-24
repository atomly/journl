import { browserFixture } from "~/testing/browser/data";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";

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
  const editor = page.locator(".better-editor-tiptap");
  const body = editor.locator("[data-better-editor-body]").first();
  await body.hover();
  await page
    .getByRole("button", { exact: true, name: "Block actions" })
    .click();
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Duplicate block" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await body.hover();
  await page.getByRole("button", { exact: true, name: "Add block" }).click();
  await expect(
    page.getByRole("listbox", { name: "Block commands" }),
  ).toBeVisible();
  await expect(editor.locator("[data-block-id]")).toHaveCount(1);
  await expect(body).toHaveText("");
  await page.keyboard.press("Escape");
  await expect(body).toHaveText("");
  await editor.click();
  await editor.pressSequentially("---");
  await expect(editor.locator("hr")).toHaveCount(1);
  await editor.pressSequentially("After divider");
  await expect(
    editor.locator('[data-better-editor-body="paragraph"]'),
  ).toHaveText("After divider");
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
  await expect(language.locator('[data-slot="select-value"]')).toHaveText(
    "javascript",
  );
  const keyword = editor.locator(".hljs-keyword");
  await expect(keyword).toHaveText("const");
  const colors = await keyword.evaluate((element) => ({
    code: getComputedStyle(element.closest("code") as HTMLElement).color,
    keyword: getComputedStyle(element).color,
  }));
  expect(colors.keyword).not.toBe(colors.code);
  await language.click();
  await page.getByRole("option", { exact: true, name: "Plain text" }).click();
  await expect(keyword).toHaveCount(0);
  await language.click();
  await page.getByRole("option", { exact: true, name: "javascript" }).click();
  await expect(keyword).toHaveText("const");
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
  await page.reload();
  await expect(language.locator('[data-slot="select-value"]')).toHaveText(
    "javascript",
  );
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
  await expect(
    editor.locator('[data-better-editor-body="bulletListItem"]'),
  ).toHaveCount(3);
  await expect(
    editor.locator(
      '[data-better-editor-children] [data-better-editor-body="bulletListItem"]',
    ),
  ).toHaveText("Child");
  await expect(editor.locator("strong")).toHaveText("bold");
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
  await page.reload();
  await expect(
    editor.locator('[data-better-editor-body="bulletListItem"]'),
  ).toHaveCount(3);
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
  const editor = page.locator(".better-editor-tiptap");
  await editor.click();
  await editor.pressSequentially("First");
  await editor.press("Enter");
  await editor.pressSequentially("Second");
  await editor.press("Enter");
  await editor.pressSequentially("Third");
  const rows = editor.locator("[data-better-editor-body]");
  await rows.first().hover();
  const handle = page.getByRole("button", {
    exact: true,
    name: "Block actions",
  });
  await handle.dragTo(rows.last(), { targetPosition: { x: 40, y: 22 } });
  await expect(rows.first()).not.toHaveText("First");
  await expect(page.locator("[data-save-status]")).toContainText("Saved");
  const targetUrl = page.url();
  await page.getByRole("button", { exact: true, name: "New page" }).click();
  await expect(page).not.toHaveURL(targetUrl);
  await page.keyboard.press("Escape");
  await editor.click();
  await page.evaluate((url) => navigator.clipboard.writeText(url), targetUrl);
  await editor.press("ControlOrMeta+v");
  const card = editor.locator(".content-reference-card");
  await expect(card).toBeVisible();
  await card.hover();
  await handle.click();
  await expect(editor.locator("[data-atom-selected]")).toHaveCount(1);
  expect(
    await card.evaluate((element) => getComputedStyle(element).boxShadow),
  ).not.toBe("none");
  await page.keyboard.press("Escape");
  await card.getByRole("button", { name: "Reference actions" }).click();
  await page
    .getByRole("menu", { exact: true, name: "Reference actions" })
    .getByRole("menuitem", { exact: true, name: "Embedded content" })
    .click();
  const embed = editor.locator(".content-embed");
  await expect(embed).toBeVisible();
  await embed.hover();
  await handle.click();
  expect(
    await embed.evaluate((element) => getComputedStyle(element).boxShadow),
  ).not.toBe("none");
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
  const editor = page.locator(".better-editor-tiptap");
  await editor.click();
  await page.evaluate((url) => navigator.clipboard.writeText(url), targetUrl);
  await editor.press("ControlOrMeta+v");
  const card = editor.locator(".content-reference-card");
  await card.hover();
  await page
    .getByRole("button", { exact: true, name: "Block actions" })
    .click();
  await expect(page.getByRole("menu")).toBeVisible();
  // A closing menu returns focus when its exit animation ends. Make that
  // animation long, so the next menu is already opening when it does.
  await page.addStyleTag({
    content:
      "[role=menu][data-ending-style] { transition: opacity 400ms !important; opacity: 0 !important; }",
  });
  await page.keyboard.press("Escape");
  // Taking focus back closes the new menu only some of the time, so record
  // whether the editor takes focus after the user focuses the new menu's
  // button. Returning focus before that, when Escape closes the first menu,
  // is expected.
  await editor.evaluate((element) => {
    const focus = { armed: false, taken: false };
    Object.assign(window, { editorFocus: focus });
    element.ownerDocument.addEventListener("focusin", (event) => {
      const target = event.target as Element;
      if (target.matches("[aria-label='Reference actions']"))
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
  // Wait past the first menu's exit animation, when it returns focus.
  await page.waitForTimeout(600);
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
  const body = editor.locator("[data-better-editor-body]").first();
  await body.tap({ position: { x: 20, y: 12 } });
  const handle = page.getByRole("button", {
    exact: true,
    name: "Block actions",
  });
  const add = page.getByRole("button", { exact: true, name: "Add block" });
  const anchored = async () => {
    await expect(handle).toBeVisible();
    await expect(add).toHaveCount(0);
    await expect
      .poll(async () => {
        const grip = await handle.boundingBox();
        const row = await body.boundingBox();
        return grip && row
          ? Math.abs(grip.y + grip.height / 2 - row.y - 15)
          : Number.POSITIVE_INFINITY;
      })
      .toBeLessThan(3);
    const bounds = await handle.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(44);
    // The margin of the journal is narrow. The handle must not cover the text.
    expect(bounds?.width).toBeGreaterThanOrEqual(24);
    const text = await body.boundingBox();
    expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(
      (text?.x ?? 0) + 4,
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
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Duplicate block" }),
  ).toBeVisible();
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
  const editor = page.locator(".better-editor-tiptap");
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
  const rows = editor.locator('[data-better-editor-body="paragraph"]');
  await rows.last().evaluate(async (element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
    await new Promise(requestAnimationFrame);
  });
  const toolbar = page.getByRole("toolbar", { name: "Editor controls" });
  await expect(toolbar).toBeVisible();
  await rows.last().hover();
  const handle = page.locator("[data-tiptap-side-menu]");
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
