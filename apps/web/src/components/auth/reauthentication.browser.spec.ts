import { expect, test } from "~/testing/browser/fixtures";

const LIST_SESSIONS = "**/api/auth/list-sessions";
const SOCIAL_SIGN_IN = "**/api/auth/sign-in/social";

test("signing in again from account security returns there", async ({
  page,
}) => {
  // The server asks for this when someone signed in too long ago.
  await page.route(LIST_SESSIONS, (route) =>
    route.fulfill({
      json: { code: "SESSION_NOT_FRESH", message: "Session is not fresh" },
      status: 403,
    }),
  );
  await page.goto("/account/security");
  await page.getByRole("button", { name: "Sign in again" }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in\?.*redirectTo=/);
  // Shown once the page can handle clicks.
  await expect(
    page.getByRole("alert").filter({ hasText: "Sign in again" }),
  ).toBeVisible();

  // Google and GitHub are not reachable from tests, so stop at the request.
  const returnAddresses: string[] = [];
  await page.route(SOCIAL_SIGN_IN, (route) => {
    returnAddresses.push(route.request().postDataJSON().callbackURL);
    return route.fulfill({ json: { message: "Stopped here" }, status: 400 });
  });
  for (const provider of ["Google", "GitHub"])
    await page.getByRole("button", { name: provider }).click();
  await expect
    .poll(() => returnAddresses)
    .toEqual(["/account/security", "/account/security"]);
});
