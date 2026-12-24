import { browserFixture, fixtureId } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";
import {
  mockChatHistory,
  mockNoteSearch,
} from "~/testing/browser/mocks/search-and-chat";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

test("search supports loading, results, empty, retry and keyboard navigation", async ({
  page,
}) => {
  const control = await mockNoteSearch(page);
  await page.goto(`${home}/journal`);
  const trigger = page.getByRole("button", {
    exact: true,
    name: "Search notes",
  });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  const input = page.getByRole("combobox", { name: "Search notes" });
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute(
    "placeholder",
    "Search pages and journal entries",
  );
  await expect(dialog.locator("[cmdk-list]")).toHaveCount(0);
  await input.fill("ab");
  await expect(dialog.getByText("Enter at least 3 characters.")).toBeVisible();
  control.set("loading");
  await input.fill("synthetic search");
  await expect(dialog.locator('[data-slot="skeleton"]').first()).toBeVisible();
  await expect.poll(control.hasStartedLoading).toBe(true);
  control.set("results");
  await expect(
    dialog.getByText("Controlled result: Browser note 25"),
  ).toBeVisible();
  await expect(dialog.locator('[data-slot="skeleton"]')).toHaveCount(0);
  await input.press("ArrowDown");
  const selected = dialog.locator('[cmdk-item][data-selected="true"]');
  await expect(selected).toHaveCount(1);
  const href = await selected.evaluate((node) =>
    node.closest("a")?.getAttribute("href"),
  );
  expect(href).toMatch(
    new RegExp(`^/w/${browserFixture.workspaces.owner}/(pages|journal)/`),
  );
  await input.press("Enter");
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(new URL(href ?? "", page.url()).href);
  await trigger.click();
  control.set("empty");
  await input.fill("synthetic empty");
  await expect(
    dialog.getByText("No results found.", { exact: true }),
  ).toBeVisible();
  await expect(dialog.locator("[cmdk-item]")).toHaveCount(0);
  control.set("error");
  await input.fill("synthetic retry");
  const retry = dialog.getByRole("button", {
    exact: true,
    name: "Try again",
  });
  await expect(retry).toBeEnabled();
  await expect(dialog.getByText("Couldn’t load search results.")).toBeVisible();
  control.set("results");
  await retry.click();
  await expect(
    dialog.getByText("Controlled result: Browser note 25"),
  ).toBeVisible();
  await expect(retry).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(input).toHaveValue("synthetic retry");
});
test("search explains the AI limit and still lets users open text matches", async ({
  page,
}) => {
  const search = await mockNoteSearch(page);
  search.set("quota");
  await page.goto(`${home}/explore`);
  await page.getByRole("button", { exact: true, name: "Search notes" }).click();
  const dialog = page.getByRole("dialog", { name: "Search your notebook" });
  const input = dialog.getByRole("combobox", { name: "Search notes" });
  await input.fill("browser note");

  await expect(dialog.getByRole("status")).toContainText(
    "AI usage limit reached",
  );
  await expect(dialog.getByRole("button", { name: "Try again" })).toHaveCount(
    0,
  );
  await dialog
    .getByRole("option", { name: /Controlled result: Browser note 25/ })
    .click();
  await expect(page).toHaveURL(
    `/w/${browserFixture.workspaces.owner}/pages/${fixtureId(25)}`,
  );
});

test("reopening a conversation restores its draft and reading position across collapse", async ({
  page,
  isMobile,
}) => {
  await mockChatHistory(page);
  await page.goto(`${home}/journal/2000-01-01`);
  const trigger = page.getByRole("button", {
    exact: true,
    name: isMobile ? "Toggle Chat Drawer" : "Toggle Chat Sidebar",
  });
  if (await trigger.isVisible()) await trigger.click();
  const panel = page
    .getByRole("region", { exact: true, name: "Chat" })
    .filter({ visible: true });
  await expect(panel.locator("[data-chat-role]")).toHaveCount(16);
  const composer = panel.getByRole("textbox", {
    exact: true,
    name: "Message",
  });
  await expect(composer).toBeEnabled();
  await composer.fill("Retained controlled draft");
  const scroll = panel.locator('[data-slot="message-scroller-viewport"]');
  await scroll.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await expect(
    panel.getByText(
      "Synthetic conversation end. Keep one small observation for tomorrow.",
      { exact: true },
    ),
  ).toBeInViewport();
  await expect(
    panel.getByRole("button", { exact: true, name: "Copy response" }).last(),
  ).toBeEnabled();
  // Signal that a person is scrolling, as a key press would. Otherwise the
  // scroller keeps following the last message and undoes the new position.
  await scroll.evaluate((node) => {
    node.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key: "PageUp" }),
    );
    node.scrollTop = Math.floor((node.scrollHeight - node.clientHeight) / 2);
  });
  await expect(scroll).toHaveAttribute("data-scrollable", "start end");
  const readingPosition = async () =>
    scroll.evaluate((node) => {
      const viewport = node.getBoundingClientRect();
      const item = Array.from(
        node.querySelectorAll<HTMLElement>("[data-message-id]"),
      ).find((item) => item.getBoundingClientRect().bottom > viewport.top + 1);
      return item
        ? {
            id: item.dataset.messageId,
            offset: item.getBoundingClientRect().top - viewport.top,
          }
        : null;
    });
  const position = await readingPosition();
  expect(position).not.toBeNull();
  await page
    .getByRole("button", { exact: true, name: "Close assistant" })
    .click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(composer).toHaveValue("Retained controlled draft");
  await expect
    .poll(async () => (await readingPosition())?.id)
    .toBe(position?.id);
  await expect
    .poll(async () =>
      Math.abs(
        ((await readingPosition())?.offset ?? Number.POSITIVE_INFINITY) -
          (position?.offset ?? 0),
      ),
    )
    .toBeLessThanOrEqual(2);
  await expect(panel.locator("[data-chat-role]")).toHaveCount(16);
});
