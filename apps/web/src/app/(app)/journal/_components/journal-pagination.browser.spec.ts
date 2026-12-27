import type { Locator, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import {
  documentApi,
  expect,
  requests,
  test,
} from "~/testing/browser/fixtures";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;

test.use({ journalPagination: true });

async function openJournal(page: Page) {
  await page.goto(`${home}/journal`);
  await expect(
    page.getByText("Pagination entry 1", { exact: true }),
  ).toBeVisible();
  return page
    .locator("div.overflow-auto")
    .filter({ has: page.locator("[data-journal-list]") });
}

// Virtualized rows may unmount as soon as they leave a narrow viewport. Visit
// each assertion target instead of assuming previously loaded rows stay in DOM.
// The viewport assertion already waits for rendering, so keep retries short.
async function scrollToOlder(scroller: Locator, target: Locator) {
  await expect(async () => {
    if (await target.count())
      await target.scrollIntoViewIfNeeded({ timeout: 1000 });
    else
      await scroller.evaluate((element) => {
        element.scrollTop += Math.max(1, element.clientHeight * 0.5);
      });
    await expect(target).toBeInViewport({ timeout: 1000 });
  }).toPass({ intervals: [100], timeout: 30_000 });
}

/** Phones hide the header while reading on. Scrolling up brings it back. */
async function pressInHeader(scroller: Locator, button: Locator) {
  await expect(async () => {
    await scroller.evaluate((element) => {
      element.scrollTop -= 40;
    });
    await button.click({ timeout: 1000 });
  }).toPass();
}

test("the journal scrolls past an unreadable stored document to healthy older writing", async ({
  page,
}) => {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (requests.saves.test(request.url())) writes.push(request.url());
  });
  const scroller = await openJournal(page);
  const unavailable = page.locator("[data-journal-content-unavailable]");
  await scrollToOlder(scroller, unavailable);
  await expect(unavailable).toContainText("This entry can’t be shown.");
  // The header explains it when asked. Nothing opens over the other entries.
  const icon = page.getByRole("button", { name: "Entry not opened" });
  await expect(icon).toBeVisible();
  const details = page.getByRole("dialog").or(page.getByRole("alertdialog"));
  await expect(details).toHaveCount(0);
  await pressInHeader(scroller, icon);
  await expect(details).toContainText("It has not been changed");
  await page.keyboard.press("Escape");
  await expect(details).toHaveCount(0);
  await expect(unavailable.locator('[contenteditable="true"]')).toHaveCount(0);
  await expect(
    page.getByText("Failed to fetch journal entries", { exact: false }),
  ).toHaveCount(0);
  await scrollToOlder(
    scroller,
    page.getByText("Pagination entry 12", { exact: true }),
  );
  await scroller.evaluate((element) => {
    element.scrollTop = 0;
  });
  await expect(
    page.getByText("Pagination entry 1", { exact: true }),
  ).toBeVisible();
  expect(writes).toEqual([]);
});

test("the header keeps pointing out a damaged day while someone writes beside it", async ({
  page,
}) => {
  await page.goto(`${home}/journal/2020-01-22`);
  const day = page.locator('[data-journal-day="2020-01-22"]');
  const editor = day.locator('[contenteditable="true"]');
  const icon = page.getByRole("button", { name: "Entry not opened" });
  await expect(editor).toBeVisible();
  await expect(icon).toBeVisible();

  // Every state of the header, from the first letter to the last save.
  const states = await page.evaluateHandle(() => {
    const seen = new Set<string>();
    const look = () =>
      seen.add(
        document.querySelector("header [role=status]")?.textContent ?? "",
      );
    look();
    new MutationObserver(look).observe(document.body, {
      characterData: true,
      childList: true,
      subtree: true,
    });
    return seen;
  });
  let saves = 0;
  page.on("response", (response) => {
    if (requests.saves.test(response.url())) saves += 1;
  });
  await editor.focus();
  await page.keyboard.type("Walked along the harbor and back. ", {
    delay: 60,
  });
  await expect.poll(() => saves).toBeGreaterThan(1);

  // The last letters, while their save is on the way.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  // Before the saves are held, or the last one of the first sentence can be
  // held without being seen. The next letters wait for that one.
  const saving = page.waitForRequest(requests.saves);
  await page.route(requests.saves, async (route) => {
    await held;
    await route.continue();
  });
  await page.keyboard.type("Rain.");
  await saving;
  const scroller = page.locator("[data-app-container]");
  await pressInHeader(scroller, icon);
  const details = page.getByRole("dialog");
  await expect(details).toContainText("Your other entries are being saved.");
  release();
  await expect(details).toContainText("Your other entries are saved.");
  expect(await states.evaluate((seen) => [...seen])).toEqual([
    "A journal entry could not be opened.",
  ]);

  await page.reload();
  await expect(editor).toContainText("Walked along the harbor and back. Rain.");
});

test("a failed next-page request preserves loaded entries and Retry resumes pagination", async ({
  page,
}) => {
  const pattern = "**/api/trpc/**";
  let aborted = 0;
  await page.route(pattern, async (route) => {
    const url = new URL(route.request().url());
    // tRPC can batch this query after backlink requests. Match the procedure
    // and its own input rather than assuming it is the first URL segment.
    const procedures = url.pathname.split("/").at(-1)?.split(",") ?? [];
    const index = procedures.indexOf("journal.getFeed");
    const input = JSON.parse(url.searchParams.get("input") ?? "{}") as Record<
      string,
      { json?: { cursor?: { before?: string } | null } }
    >;
    if (index >= 0 && input[index]?.json?.cursor?.before) {
      aborted++;
      await route.abort();
    } else await route.continue();
  });
  const scroller = await openJournal(page);
  await expect(async () => {
    await scroller.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expect(
      page.getByText("Older entries couldn’t be loaded."),
    ).toBeVisible({
      timeout: 1000,
    });
  }).toPass({ timeout: 30_000 });
  expect(aborted).toBeGreaterThan(0);
  await expect(page.getByText("The journal couldn’t be loaded.")).toHaveCount(
    0,
  );
  await scroller.evaluate((element) => {
    element.scrollTop = 0;
  });
  await expect(
    page.getByText("Pagination entry 1", { exact: true }),
  ).toBeVisible();
  await page.unroute(pattern);
  await scroller.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await page.getByRole("button", { exact: true, name: "Try again" }).click();
  await scrollToOlder(
    scroller,
    page.getByText("Pagination entry 12", { exact: true }),
  );
});

test("scrolling entries replaces the documents on one live stream", async ({
  page,
}) => {
  await page.addInitScript((changes) => {
    const streams = new Set<EventSource>();
    let peak = 0;
    const NativeSource = window.EventSource;
    window.EventSource = class extends NativeSource {
      constructor(url: string | URL, options?: EventSourceInit) {
        super(url, options);
        if (this.url.includes(changes)) {
          streams.add(this);
          peak = Math.max(peak, streams.size);
        }
      }
      override close() {
        streams.delete(this);
        super.close();
      }
    };
    Object.assign(window, {
      journalStream: () => {
        const open = [...streams].find(
          (s) => s.readyState === EventSource.OPEN,
        );
        return {
          ids: open ? new URL(open.url).searchParams.getAll("document") : [],
          peak,
        };
      },
    });
  }, `${documentApi.changes}?`);
  const current = () =>
    page.evaluate(() =>
      (
        window as typeof window & {
          journalStream(): { ids: string[]; peak: number };
        }
      ).journalStream(),
    );
  const scroller = await openJournal(page);
  // Virtualization can replace the stream between two browser evaluations.
  // Keep the IDs from the same observation that satisfied the assertion.
  let first: string[] = [];
  await expect
    .poll(async () => {
      first = (await current()).ids;
      return first.length;
    })
    .toBeGreaterThan(1);
  await scrollToOlder(
    scroller,
    page.getByText("Pagination entry 12", { exact: true }),
  );
  await expect
    .poll(async () => {
      const { ids } = await current();
      return ids.length > 0 && first.some((id) => !ids.includes(id));
    })
    .toBe(true);
  expect((await current()).peak).toBe(1);
});
