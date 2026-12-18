import { fixtureId } from "~/testing/browser/data";
import {
  browserFolder,
  expect,
  scrollLibraryTo,
  test,
} from "~/testing/browser/fixtures";

test("Library expansion reveals a paginated folder and keyboard actions remain available", async ({
  page,
}, info) => {
  await page.goto("/explore");
  if (info.project.name === "mobile-webkit") {
    const trigger = page.getByRole("button", { name: "Toggle Sidebar" });
    await expect(trigger).toBeEnabled();
    await trigger.tap();
    const drawer = page.getByRole("dialog", { name: "Notebook navigation" });
    await expect(drawer).toBeVisible();
    await expect(
      drawer.getByRole("button", { name: "Search workspace" }),
    ).toHaveCount(0);
    await expect(
      drawer.getByRole("heading", { exact: true, name: "Navigation" }),
    ).toBeVisible();
    await expect(
      drawer.getByRole("heading", { name: "Library" }),
    ).toBeVisible();
  }
  await scrollLibraryTo(browserFolder(page));
  const folder = page.getByRole("button", {
    exact: true,
    name: "Expand Browser folder",
  });
  if (info.project.name === "mobile-webkit") await folder.tap();
  else {
    await folder.focus();
    await page.keyboard.press("Enter");
  }
  await expect(
    page.getByRole("link", { exact: true, name: "Browser note 01" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { exact: true, name: "Collapse Browser folder" }),
  ).toBeVisible();
  if (info.project.name === "mobile-webkit") {
    const drawer = page.getByRole("dialog", { name: "Notebook navigation" });
    const scroller = drawer.locator("[data-shell-navigation-body]");
    const create = drawer.getByRole("button", {
      exact: true,
      name: "New page",
    });
    // Finding the folder may have scrolled the drawer. Start from the top.
    await scroller.evaluate((node) => {
      node.scrollTop = 0;
    });
    await expect(create).toBeInViewport();
    // The drawer can still be growing as the library renders, and a scroll
    // before it overflows does nothing. Scroll again until it moves.
    await expect(async () => {
      await scroller.evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
      await expect(create).not.toBeInViewport({ timeout: 1000 });
    }).toPass();
    await scroller.evaluate((node) => {
      node.scrollTop = 0;
    });
  }

  const actions = page.getByRole("button", {
    exact: true,
    name: "Actions for Browser note 01",
  });
  if (info.project.name === "mobile-webkit") await actions.tap();
  else {
    await actions.focus();
    await page.keyboard.press("Enter");
  }
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Move down" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Move to…" }),
  ).toBeEnabled();
  await page.keyboard.press("Escape");
});

test("explicit expansion survives navigation and reload", async ({
  page,
}, info) => {
  const showSidebar = async () => {
    if (info.project.name === "mobile-webkit")
      await page
        .getByRole("button", { name: "Toggle Sidebar" })
        .first()
        .click();
  };
  await page.goto("/explore");
  await showSidebar();
  await scrollLibraryTo(browserFolder(page));
  await page
    .getByRole("button", { exact: true, name: "Expand Browser folder" })
    .click();
  await expect(
    page.getByRole("link", { exact: true, name: "Browser note 01" }),
  ).toBeVisible();
  await page.reload();
  await showSidebar();
  await scrollLibraryTo(browserFolder(page));
  await expect(
    page.getByRole("button", { exact: true, name: "Collapse Browser folder" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { exact: true, name: "Browser note 01" }),
  ).toBeVisible();
  await page
    .getByRole("link", { exact: true, name: "Browser note 01" })
    .click();
  await expect(page).toHaveURL(/\/pages\//);
  await showSidebar();
  await scrollLibraryTo(browserFolder(page));
  const library = page.getByRole("group", { exact: true, name: "Library" });
  const toggle = library.getByRole("button", { exact: true, name: "Library" });
  const note = library.getByRole("link", {
    exact: true,
    name: "Browser note 01",
  });
  await expect(note).toHaveAttribute("aria-current", "page");
  await expect(
    library.locator(
      '[data-sidebar="menu-sub-button"][data-active="true"]:visible',
    ),
  ).toContainText("Browser note 01");
  await expect(toggle).toHaveAttribute("data-active", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(note).toBeHidden();
  await expect(
    page.getByRole("link", { exact: true, name: "Journal" }),
  ).toBeVisible();
  await toggle.click();
  await scrollLibraryTo(browserFolder(page));
  await expect(
    page.getByRole("button", { exact: true, name: "Collapse Browser folder" }),
  ).toBeVisible();
});

test("active ancestors reopen on a new target while manual collapse wins on the same target", async ({
  page,
}, info) => {
  const showSidebar = async () => {
    if (info.project.name === "mobile-webkit")
      await page
        .getByRole("button", { name: "Toggle Sidebar" })
        .first()
        .click();
  };
  await page.goto(`/pages/${fixtureId(1)}`);
  await showSidebar();
  await scrollLibraryTo(browserFolder(page));
  await expect(
    page.getByRole("button", { exact: true, name: "Collapse Browser folder" }),
  ).toBeVisible();
  await page
    .getByRole("button", { exact: true, name: "Collapse Browser folder" })
    .click();
  await expect(
    page.getByRole("button", { exact: true, name: "Expand Browser folder" }),
  ).toBeVisible();
  await page.goto(`/pages/${fixtureId(2)}`);
  await showSidebar();
  await scrollLibraryTo(browserFolder(page));
  await expect(
    page.getByRole("button", { exact: true, name: "Collapse Browser folder" }),
  ).toBeVisible();
});

test("page actions appear on hover or focus and delete stays inside the menu", async ({
  page,
}, info) => {
  await page.goto("/explore");
  if (info.project.name === "mobile-webkit")
    await page.getByRole("button", { name: "Toggle Sidebar" }).first().click();
  await scrollLibraryTo(browserFolder(page));
  await page
    .getByRole("button", { exact: true, name: "Expand Browser folder" })
    .click();
  const link = page.getByRole("link", { exact: true, name: "Browser note 01" });
  await expect(link).toBeVisible();
  const row = link.locator("xpath=ancestor::li[1]");
  const actions = row.getByRole("button", {
    exact: true,
    name: "Actions for Browser note 01",
  });
  if (info.project.name === "desktop-chromium") {
    // Touch retains the existing swipe-to-delete affordance.
    await expect(
      row.getByRole("button", { exact: true, name: "Delete page" }),
    ).toHaveCount(0);
    await page.mouse.move(1, 1);
    await expect(actions).toHaveCSS("opacity", "0");
    await row.hover();
    await expect(actions).toHaveCSS("opacity", "1");
    await page.mouse.move(1, 1);
    await expect(actions).toHaveCSS("opacity", "0");
    await actions.focus();
    await expect(actions).toHaveCSS("opacity", "1");
    await page.keyboard.press("Enter");
  } else await actions.tap();
  const remove = page.getByRole("menuitem", {
    exact: true,
    name: "Delete page",
  });
  await expect(remove).toBeVisible();
  await expect(
    page.getByRole("menuitem", { exact: true, name: "Move to…" }),
  ).toBeVisible();
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Delete Page" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Browser note 01");
  await dialog.getByRole("button", { exact: true, name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(link).toBeVisible();
  await expect(actions).toBeFocused();
});

test.describe("wide touchscreens", () => {
  test.use({ hasTouch: true, viewport: { height: 900, width: 1024 } });
  test("page actions remain available without hover", async ({ page }) => {
    await page.goto("/explore");
    await page
      .getByRole("button", { exact: true, name: "Toggle Sidebar" })
      .tap();
    await scrollLibraryTo(browserFolder(page));
    await page
      .getByRole("button", { exact: true, name: "Expand Browser folder" })
      .tap();
    const actions = page.getByRole("button", {
      exact: true,
      name: "Actions for Browser note 01",
    });
    expect(
      await page.evaluate(
        () => matchMedia("(hover: hover) and (pointer: fine)").matches,
      ),
    ).toBe(false);
    await expect(actions).toHaveCSS("opacity", "1");
    await actions.tap();
    await expect(
      page.getByRole("menuitem", { exact: true, name: "Delete page" }),
    ).toBeVisible();
  });
});

test.describe("native touch swipe", () => {
  test.use({ hasTouch: true });
  test("touch swipe reveals Delete and the next tap closes without navigation", async ({
    page,
    context,
  }, info) => {
    test.skip(
      info.project.name !== "desktop-chromium",
      "Native touch drag uses Chromium's input protocol; WebKit exposes taps only",
    );
    await page.setViewportSize({ height: 844, width: 390 });
    const input = await context.newCDPSession(page);
    await page.goto("/explore");
    await page
      .getByRole("button", { exact: true, name: "Toggle Sidebar" })
      .click();
    await scrollLibraryTo(browserFolder(page));
    await page
      .getByRole("button", { exact: true, name: "Expand Browser folder" })
      .click();
    const link = page.getByRole("link", {
      exact: true,
      name: "Browser note 01",
    });
    const swipe = link
      .locator("xpath=ancestor::li[1]")
      .locator('[data-slot="swipe-action"]');
    const reveal = swipe.locator('[data-slot="swipe-action-reveal"]');
    await expect(link).toBeVisible();
    await expect(reveal).toBeHidden();
    const content = swipe.locator('[data-slot="swipe-action-content"]');
    // A visible row may still be moving as the drawer and folder expand.
    await link.tap({ trial: true });
    const box = await swipe.boundingBox();
    if (!box) throw new Error("Missing swipe bounds");
    const x = box.x + box.width - 100;
    const y = box.y + box.height / 2;
    await input.send("Input.dispatchTouchEvent", {
      touchPoints: [{ x, y }],
      type: "touchStart",
    });
    // Chromium can hold small moves until the finger travels farther.
    // Cross that threshold before a slow runner turns the swipe into a long press.
    await input.send("Input.dispatchTouchEvent", {
      touchPoints: [{ x: x - 60, y }],
      type: "touchMove",
    });
    await expect(content).toHaveCSS("transform", "matrix(1, 0, 0, 1, -60, 0)");
    await input.send("Input.dispatchTouchEvent", {
      touchPoints: [],
      type: "touchEnd",
    });
    await expect(
      reveal.getByRole("button", { exact: true, name: "Delete page" }),
    ).toBeVisible();
    const url = page.url();
    // Tap the row after it settles into the open position.
    await expect(content).toHaveCSS("transform", "matrix(1, 0, 0, 1, -80, 0)");
    await link.tap();
    await expect(reveal).toBeHidden();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("dialog", { name: "Delete Page" })).toHaveCount(
      0,
    );
  });
});
