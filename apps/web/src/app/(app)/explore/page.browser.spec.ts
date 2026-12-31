import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

test("a thread opens from Explore, takes a new name and shows its notes", async ({
  page,
}) => {
  await page.goto(`${home}/explore`);
  await page.getByRole("button", { exact: true, name: "List view" }).click();
  await page.getByRole("button", { name: /Browser thread/ }).click();
  await page.getByRole("link", { name: /Explore thread/ }).click();
  const rename = async (name: string) => {
    await page
      .getByRole("button", { exact: true, name: "Rename thread" })
      .click();
    await page.getByRole("textbox", { name: "Thread name" }).fill(name);
    await page.getByRole("button", { exact: true, name: "Save name" }).click();
    await expect(
      page.getByRole("heading", { exact: true, name }),
    ).toBeVisible();
  };
  await rename("Garden thread");
  await page.reload();
  await expect(
    page.getByRole("heading", { exact: true, name: "Garden thread" }),
  ).toBeVisible();
  // Other tests look for the seeded name.
  await rename("Browser thread");

  await page
    .getByRole("button", { exact: true, name: "Preview Browser note 01" })
    .click();
  await expect(
    page
      .getByRole("region", { exact: true, name: "Note preview" })
      .getByRole("link", { name: /Read passage/ })
      .first(),
  ).toBeVisible();
});
