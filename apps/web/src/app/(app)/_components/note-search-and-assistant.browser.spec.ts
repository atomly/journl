import { browserFixture, fixtureId } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";
import { mockNoteSearch } from "~/testing/browser/mocks/search-and-chat";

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
