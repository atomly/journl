import type { Page } from "@playwright/test";
import { browserFixture, fixtureId } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";
import { pageEditor } from "~/testing/browser/writing";

const home = `/w/${browserFixture.workspaces.owner}`;

/** How much moved by itself since the page opened. The browser measures it. */
const moved = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        new PerformanceObserver((list) =>
          resolve(
            list
              .getEntries()
              .reduce(
                (sum, entry) => sum + Number(Reflect.get(entry, "value")),
                0,
              ),
          ),
        ).observe({ buffered: true, type: "layout-shift" });
        setTimeout(resolve, 200, 0);
      }),
  );

for (const [name, path] of [
  ["the journal", "/journal"],
  ["a day", "/journal/2020-01-26"],
  ["a page", `/pages/${fixtureId(25)}`],
])
  test(`nothing moves while ${name} loads`, { tag: "@computer" }, async ({
    page,
  }) => {
    await page.goto(`${home}${path}`);
    await expect(pageEditor(page).first()).toBeEditable();
    expect(await moved(page)).toBe(0);
  });
