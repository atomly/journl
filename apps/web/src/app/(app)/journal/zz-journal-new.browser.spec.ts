import type { BrowserContext, Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";

test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    const draw = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (step) =>
      window.setTimeout(() => draw(step), 1000);
  }),
);

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.paginationOwner}`;
const date = "2020-01-31";

test.use({
  journalPagination: true,
  // Playwright hides scrollbars, but most people with a mouse see them.
  launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
});

/**
 * Note every place that a day is drawn at, from the first frame on. Until the
 * day is there, that is the place of the first skeleton.
 */
async function recordDay(page: Page, date?: string) {
  await page.addInitScript((date) => {
    const places: string[] = [];
    Object.assign(window, { places });
    const painted = new MessageChannel();
    const round = (value: number) => Math.round(value * 10) / 10;
    painted.port1.onmessage = () => {
      const day =
        document.querySelector(`[data-journal-day="${date}"]`) ??
        document.querySelector(".journal-day");
      const writing = day?.querySelector(
        "[data-editor-skeleton-body], .better-editor-tiptap-host",
      );
      if (day && writing) {
        const { left, top, width } = day.getBoundingClientRect();
        const text = writing.getBoundingClientRect().top;
        const place = `left ${round(left)}, top ${round(top)}, width ${round(width)}, writing ${round(text)}`;
        if (place !== places.at(-1)) places.push(place);
      }
    };
    // The task after a frame sees what was drawn, including the corrections
    // that a page makes just before that.
    const look = () => {
      painted.port2.postMessage("");
      requestAnimationFrame(look);
    };
    look();
  }, date);
  return (): Promise<string[]> =>
    page.evaluate(() => Reflect.get(window, "places"));
}

/** Wait until a day is noted. It then has one place, and may not get another. */
const expectNoted = (places: () => Promise<string[]>) =>
  expect.poll(async () => (await places()).length).toBe(1);

/** Keep the page as the server drew it, until `run` is called. */
async function holdScripts(page: Page) {
  let run!: () => void;
  const running = new Promise<void>((resolve) => {
    run = resolve;
  });
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await running;
    await route.continue();
  });
  return run;
}

function setPanels(
  context: BrowserContext,
  url: string | undefined,
  panels: { appSidebarOpen: boolean; chatSidebarOpen: boolean },
) {
  return context.addCookies([
    {
      name: "journl:preferences",
      url,
      value: encodeURIComponent(
        JSON.stringify({ ...panels, appSidebarWidthRem: 20 }),
      ),
    },
  ]);
}

const calendar = (page: Page) =>
  page.getByRole("complementary", { name: "Calendar" });

const WIDTHS = [
  // With the widest sidebar this leaves the journal 800 pixels, just enough.
  { beside: true, chat: false, sidebar: true, width: 1185 },
  { beside: false, chat: false, sidebar: true, width: 1184 },
  { beside: false, chat: false, sidebar: true, width: 900 },
  { beside: true, chat: false, sidebar: true, width: 1440 },
  { beside: true, chat: false, sidebar: false, width: 1440 },
  { beside: false, chat: true, sidebar: true, width: 1440 },
  { beside: false, chat: true, sidebar: false, width: 1920 },
];

for (const { beside, chat, sidebar, width } of WIDTHS)
  test(`the days stay where they are while the journal loads: ${width} pixels, sidebar ${sidebar ? "open" : "closed"}, assistant ${chat ? "open" : "closed"}`, async ({
    baseURL,
    context,
    isMobile,
    page,
  }) => {
    test.skip(isMobile, "Desktop widths");
    await page.setViewportSize({ height: 900, width });
    await setPanels(context, baseURL, {
      appSidebarOpen: sidebar,
      chatSidebarOpen: chat,
    });
    const places = await recordDay(page);
    const run = await holdScripts(page);
    await page.goto(`${home}/journal`, { waitUntil: "commit" });
    await expectNoted(places);
    if (beside) await expect(calendar(page)).toBeVisible();
    else await expect(calendar(page)).toBeHidden();
    run();
    await expect(journalEditor(page, date)).toBeEditable();
    if (beside) await expect(calendar(page).getByRole("grid")).toBeVisible();
    else await expect(calendar(page)).toBeHidden();
    expect(await places()).toHaveLength(1);
  });

test("the days stay where they are while the journal loads on a phone", async ({
  isMobile,
  page,
}) => {
  test.skip(!isMobile, "Phone width");
  const places = await recordDay(page);
  const run = await holdScripts(page);
  await page.goto(`${home}/journal`, { waitUntil: "commit" });
  await expectNoted(places);
  run();
  await expect(journalEditor(page, date)).toBeEditable();
  await expect(calendar(page)).toBeHidden();
  expect(await places()).toHaveLength(1);
});

test("a linked day stays where it is while the journal loads", async ({
  page,
}) => {
  const linked = "2020-01-26";
  const places = await recordDay(page, linked);
  const run = await holdScripts(page);
  await page.goto(`${home}/journal/${linked}`, { waitUntil: "commit" });
  await expectNoted(places);
  run();
  await expect(journalEditor(page, linked)).toBeEditable();
  expect(await places()).toHaveLength(1);
});

test("the days stay where they are when someone comes from a page", async ({
  baseURL,
  context,
  isMobile,
  page,
}) => {
  test.skip(isMobile, "The navigation covers the journal");
  await page.setViewportSize({ height: 900, width: 1440 });
  const places = await recordDay(page);
  await setPanels(context, baseURL, {
    appSidebarOpen: true,
    chatSidebarOpen: false,
  });
  await page.goto(`${home}/pages`);
  await page.getByRole("link", { exact: true, name: "Journal" }).click();
  await expect(journalEditor(page, date)).toBeEditable();
  await expect(calendar(page).getByRole("grid")).toBeVisible();
  expect(await places()).toHaveLength(1);
});

test.describe("without any writing", () => {
  test.use({ journalPagination: false, workspaceReview: true });

  // The skeleton scrolls. A journal this short does not, and has no scrollbar.
  test("the first day stays where it is on a tall screen", async ({
    isMobile,
    page,
  }) => {
    test.skip(isMobile, "Phones have no scrollbar beside the days");
    await page.setViewportSize({ height: 1100, width: 1440 });
    const places = await recordDay(page);
    await page.goto(`/w/${browserFixture.workspaces.workspaceOwner}/journal`);
    await expect(
      page.locator("[data-journal-day]").getByRole("textbox"),
    ).toBeEditable();
    expect(await places()).toHaveLength(1);
  });
});
