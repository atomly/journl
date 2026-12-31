import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

test.use({ otherOwner: true });

test("nobody can look up someone else's subscription", {
  tag: "@computer",
}, async ({ page }) => {
  const list = (userId: string) =>
    page.request.get(`/api/auth/subscription/list?referenceId=${userId}`);

  expect((await list(browserFixture.otherOwner)).status()).toBe(200);
  expect((await list(browserFixture.owner)).status()).toBe(401);
});
