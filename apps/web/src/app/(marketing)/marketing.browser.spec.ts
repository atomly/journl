import { expect, test } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

test("a visitor finds the policies, sign-in and the invite form", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const title = (name: string) => page.getByRole("heading", { level: 1, name });
  await expect(title("A notebook for everyday life")).toBeVisible();
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveClass(/\blight\b/);

  await page.getByRole("link", { name: "Privacy Policy" }).click();
  await expect(title("Privacy Policy")).toBeVisible();
  await page.getByRole("link", { name: "Terms of Service" }).click();
  await expect(title("Terms of Service")).toBeVisible();

  await page.goto("/");
  const navigation = page.getByRole("navigation", {
    name: "Public navigation",
  });
  await navigation.getByRole("link", { name: "Get started" }).click();
  await expect(
    page.getByRole("textbox", { name: "Invite code" }),
  ).toBeVisible();
  await page
    .getByRole("main")
    .getByRole("link", { exact: true, name: "Sign in" })
    .click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(navigation).toBeVisible();

  // A private address asks to sign in, and is where that leads.
  await page.goto(`${home}/journal`);
  await expect(page).toHaveURL(
    `/auth/sign-in?redirectTo=${encodeURIComponent(`${home}/journal`)}`,
  );
});
