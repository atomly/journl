import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

// An account without a subscription, so the header offers one.
test.use({ journalPagination: true });

test.describe("before the page's code has loaded", () => {
  test.use({ javaScriptEnabled: false });

  test("the header and the sidebar have what the server knows", async ({
    isMobile,
    page,
  }) => {
    await page.goto(
      `/w/${browserFixture.workspaces.paginationOwner}/journal/2020-01-31`,
    );
    const header = page.locator("header[data-hidden]");
    if (isMobile) {
      await expect(
        header.getByRole("button", { name: "Search notes" }),
      ).toBeVisible();
      // A phone has no room for the offer.
      await expect(header.getByRole("button", { name: /Upgrade/ })).toHaveCount(
        0,
      );
      return;
    }
    await expect(header).toContainText("Personal");
    await expect(header).toContainText("January 31, 2020");
    await expect(header.getByRole("button", { name: /Upgrade/ })).toBeVisible();
    await expect(
      page.getByRole("link", { exact: true, name: "Explore" }),
    ).toBeVisible();
  });
});
