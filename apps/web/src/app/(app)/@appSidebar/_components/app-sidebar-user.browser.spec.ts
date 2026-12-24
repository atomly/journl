import { browserFixture } from "~/testing/browser/data";
import {
  browserFolder,
  expect,
  observePageErrors,
  scrollPagesTo,
  test,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

test("shipped account dropdown hosts the shipped theme control and signs out", async ({
  page,
}, info) => {
  const errors = await observePageErrors(page);
  await page.goto(`${home}/journal`);
  await expect(page.getByRole("button", { name: "Toggle theme" })).toHaveCount(
    0,
  );
  const openAccountMenu = async () => {
    if (info.project.name === "mobile-webkit") {
      await page
        .getByRole("button", { name: "Toggle Sidebar" })
        .first()
        .click();
      await scrollPagesTo(browserFolder(page));
      const expand = page.getByRole("button", {
        exact: true,
        name: "Expand Browser folder",
      });
      await expect(
        expand.or(
          page.getByRole("button", {
            exact: true,
            name: "Collapse Browser folder",
          }),
        ),
      ).toBeVisible();
      if (await expand.isVisible()) await expand.click();
      await expect(
        page.getByRole("link", { exact: true, name: "Browser note 01" }),
      ).toBeVisible();
    }
    const account = page.locator(
      '[data-sidebar="footer"] button[aria-haspopup="menu"]',
    );
    await expect(account).toBeVisible();
    await expect
      .poll(() =>
        account.evaluate((button) => {
          const sidebar = button.closest('[data-sidebar="sidebar"]');
          const footer = button.closest('[data-sidebar="footer"]');
          if (!sidebar || !footer) return Number.POSITIVE_INFINITY;
          return Math.abs(
            sidebar.getBoundingClientRect().bottom -
              footer.getBoundingClientRect().bottom,
          );
        }),
      )
      .toBeLessThanOrEqual(1);
    await account.click();
    await expect(
      page.getByRole("menuitem", { exact: true, name: "Settings" }),
    ).toBeVisible();
    await expect(
      page.getByRole("tab", { exact: true, name: "System" }),
    ).toBeVisible();
    await expect(page.getByRole("menu")).toBeInViewport({ ratio: 1 });
    if (info.project.name === "mobile-webkit") {
      await page.locator("[data-shell-navigation-body]").evaluate((body) => {
        body.scrollTop = 0;
      });
      await expect(page.getByRole("menu")).toBeInViewport({ ratio: 1 });
    }
    expect(errors).toEqual([]);
  };
  await openAccountMenu();
  const menu = page.getByRole("menu");
  const colors = await menu.evaluate((element) => {
    const divider = element.querySelector(
      '[data-slot="dropdown-menu-separator"]',
    );
    const header = document.querySelector("header .border-sidebar-border");
    const sidebarDivider = document.querySelector(
      '[data-slot="sidebar"] [data-slot="separator"]',
    );
    return {
      border: getComputedStyle(element).borderTopColor,
      dark: document.documentElement.classList.contains("dark"),
      divider: divider ? getComputedStyle(divider).backgroundColor : null,
      header: header ? getComputedStyle(header).borderTopColor : null,
      sidebarDivider: sidebarDivider
        ? getComputedStyle(sidebarDivider).backgroundColor
        : null,
      width: getComputedStyle(element).borderTopWidth,
    };
  });
  expect(colors.width).toBe("1px");
  expect(colors.header).toBe(
    colors.dark ? "rgba(255, 255, 255, 0.23)" : "rgba(255, 255, 255, 0.93)",
  );
  // A dark popup needs a brighter edge than a line inside it.
  if (colors.dark) expect(colors.border).toBe(colors.header);
  else expect(colors.border).toBe(colors.sidebarDivider);
  expect(colors.divider).toBe(colors.sidebarDivider);
  await page.getByRole("tab", { exact: true, name: "Light" }).click();
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
  await expect(menu).toBeVisible();
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("account-light.png"),
  });
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
  await openAccountMenu();
  await expect(
    page.getByRole("tab", { exact: true, name: "Light" }),
  ).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { exact: true, name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("account-dark.png"),
  });
  const themeRow = menu
    .getByRole("menuitem")
    .filter({ has: page.getByRole("tablist") });
  await themeRow.focus();
  await expect(
    page.getByRole("tab", { exact: true, name: "Dark" }),
  ).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("theme")))
    .toBe("system");
  // The shipped control forwards Up/Down back to neighboring menu items.
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("menuitem", { name: /^sign out$/i }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/", { timeout: 60_000 });
  await expect(
    page.getByRole("navigation", { name: "Public navigation" }),
  ).toBeVisible();
  const session = await page.request.get("/api/auth/get-session");
  expect(await session.json()).toBeNull();
  await page
    .getByRole("navigation", { name: "Public navigation" })
    .getByRole("link", { name: "Sign in" })
    .click();
  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("navigation", { name: "Public navigation" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("shipped Appearance card and account dropdown share the persisted theme", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    if (!document.startViewTransition) return;
    const observeReveal = () => {
      const root = document.documentElement;
      new MutationObserver(() => {
        if (root.hasAttribute("data-theme-reveal")) {
          root.dataset.observedThemeOrigin = root.style.getPropertyValue(
            "--theme-reveal-origin",
          );
        }
      }).observe(root, {
        attributeFilter: ["data-theme-reveal"],
      });
    };
    if (document.documentElement) observeReveal();
    else
      document.addEventListener("DOMContentLoaded", observeReveal, {
        once: true,
      });
  });
  const root = page.locator("html");
  const expectReveal = async () => {
    if (await page.evaluate(() => Boolean(document.startViewTransition))) {
      await expect(root).toHaveAttribute(
        "data-observed-theme-origin",
        /^-?[\d.]+px -?[\d.]+px$/,
      );
      await expect(root).not.toHaveAttribute("data-theme-reveal", "");
    }
  };
  await page.goto("/auth/sign-in");
  await expect(page).toHaveURL("/account/settings");
  await expect(page.locator("[data-app-container]")).toContainText(
    "Appearance",
  );
  await expect(
    page.getByRole("heading", { exact: true, name: "Appearance" }),
  ).toBeVisible();
  await page.getByRole("radio", { name: /^Light\b/ }).click();
  await expect(root).toHaveClass(/\blight\b/);
  await expectReveal();
  await page.goto(`${home}/journal`);
  const sidebarToggle = page
    .getByRole("button", { name: "Toggle Sidebar" })
    .first();
  if (info.project.name === "mobile-webkit") await sidebarToggle.click();
  await page
    .locator('[data-sidebar="footer"] button[aria-haspopup="menu"]')
    .click();
  await expect(
    page.getByRole("tab", { exact: true, name: "Light" }),
  ).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { exact: true, name: "Dark" }).click();
  await expect(root).toHaveClass(/\bdark\b/);
  await expectReveal();
  await page.getByRole("menuitem", { exact: true, name: "Settings" }).click();
  await expect(page.getByRole("radio", { name: /^Dark\b/ })).toBeChecked();
  // Settings renders before the closing mobile sheet restores keyboard focus.
  if (info.project.name === "mobile-webkit")
    await expect(sidebarToggle).toBeFocused();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await root.evaluate((element) =>
    element.removeAttribute("data-observed-theme-origin"),
  );
  await page.getByRole("radio", { name: /^Light\b/ }).press("Space");
  await expect(root).toHaveClass(/\blight\b/);
  await expect(root).not.toHaveAttribute("data-observed-theme-origin");
});

test("shipped account dropdown works in the collapsed desktop sidebar", async ({
  page,
}, info) => {
  test.skip(
    info.project.name === "mobile-webkit",
    "Mobile uses the sidebar sheet rather than the desktop rail",
  );
  const errors = await observePageErrors(page);
  await page.goto(`${home}/journal`);
  const sidebar = page.locator('[data-slot="sidebar"][data-side="left"]');
  await expect(sidebar).toBeVisible();
  if ((await sidebar.getAttribute("data-state")) === "expanded")
    await page.getByRole("button", { name: "Toggle Sidebar" }).first().click();
  await expect(sidebar).toHaveAttribute("data-state", "collapsed");
  await page.getByRole("button", { exact: true, name: "Account" }).click();
  await expect(
    page.getByRole("tab", { exact: true, name: "Light" }),
  ).toBeVisible();
  await page.getByRole("tab", { exact: true, name: "Light" }).click();
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { exact: true, name: "Search notes" }).click();
  const search = page.getByRole("dialog", {
    name: "Search your notebook",
  });
  await expect(search).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(search).toBeHidden();
  await page.keyboard.press("ControlOrMeta+k");
  await expect(search).toBeVisible();
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
});

test("page error observation keeps real exceptions and rejections across documents", async ({
  page,
}) => {
  const errors = await observePageErrors(page);
  await page.goto("/");
  await page.addScriptTag({
    content:
      'setTimeout(() => { throw new Error("uncaught exception control"); }, 0);',
  });
  await expect.poll(() => errors).toEqual(["uncaught exception control"]);
  await page.goto("/");
  await page.addScriptTag({
    content: 'void Promise.reject(new Error("rejection control"));',
  });
  await expect
    .poll(() => errors)
    .toEqual(["uncaught exception control", "rejection control"]);
  await page.addScriptTag({
    content: 'void Promise.reject({ code: "non-error rejection control" });',
  });
  await expect
    .poll(() => errors)
    .toEqual([
      "uncaught exception control",
      "rejection control",
      '{"code":"non-error rejection control"}',
    ]);
});
