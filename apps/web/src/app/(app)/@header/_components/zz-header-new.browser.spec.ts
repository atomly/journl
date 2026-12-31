import type { BrowserContext, Page } from "@playwright/test";
import { browserFixture, fixtureId } from "~/testing/browser/data";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";
import { expectPanelOpen, pageEditor } from "~/testing/browser/writing";

test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    const draw = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (step) =>
      window.setTimeout(() => draw(step), 1000);
  }),
);

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;
/** An account without a subscription, so the header offers one. */
const free = `/w/${browserFixture.workspaces.paginationOwner}`;
const crumbs = (page: Page) => page.locator('[data-slot="header-crumbs"]');

type Part = { left: number; text: string };

type Drawn = {
  actions: Part[][];
  crumbs: Part[][];
  /** The parts of the sidebar, from the top down. */
  navigation: { text: string; top: number }[][];
};

/** Note every line that the header has drawn, from the first frame on. */
async function recordHeader(page: Page) {
  await page.addInitScript(() => {
    const drawn: Drawn = { actions: [], crumbs: [], navigation: [] };
    Object.assign(window, { drawn });
    // The browser can draw while it still reads the HTML of a line. It has read
    // a part completely once anything comes after it.
    const isRead = (selector: string) => {
      const part = document.querySelector(selector);
      if (!part || document.readyState !== "loading") return Boolean(part);
      let at: Element | null = part;
      while (at && !at.nextSibling) at = at.parentElement;
      return at !== null;
    };
    const add = (lines: Part[][], selector: string) => {
      const line = [...document.querySelectorAll(selector)].flatMap((part) => {
        if (getComputedStyle(part).display === "none") return [];
        const { left, width } = part.getBoundingClientRect();
        const loading =
          part.matches('[data-slot="skeleton"]') ||
          part.querySelector('[data-slot="skeleton"]');
        const text = part.textContent.trim() || part.ariaLabel || "";
        return [
          {
            left: Math.round(left),
            // An empty name has no width. It is a gap in the line.
            text: loading ? "(loading)" : width ? text : "(nothing)",
          },
        ];
      });
      if (line.length && JSON.stringify(line) !== JSON.stringify(lines.at(-1)))
        lines.push(line);
    };
    const painted = new MessageChannel();
    painted.port1.onmessage = () => {
      if (isRead('[data-slot="header-crumbs"]'))
        add(drawn.crumbs, '[data-slot="header-crumbs"] > *');
      if (isRead('[data-slot="header-actions"]'))
        add(drawn.actions, '[data-slot="header-actions"] > button');
      if (!isRead(".journl-navigation-primary")) return;
      const navigation = [
        ...document.querySelectorAll(
          '[data-side="left"] h2, [data-side="left"] .journl-navigation-primary a',
        ),
      ].map((part) => ({
        text: part.textContent.trim(),
        top: Math.round(part.getBoundingClientRect().top),
      }));
      if (
        navigation.length &&
        JSON.stringify(navigation) !== JSON.stringify(drawn.navigation.at(-1))
      )
        drawn.navigation.push(navigation);
    };
    // The task after a frame sees what was drawn.
    const look = () => {
      painted.port2.postMessage("");
      requestAnimationFrame(look);
    };
    look();
  });
  return async (): Promise<Drawn> =>
    await page.evaluate(() => Reflect.get(window, "drawn"));
}

/** Wait until the header is noted as the server drew it. */
const expectNoted = (header: () => Promise<Drawn>) =>
  expect.poll(async () => (await header()).crumbs.length).toBe(1);

const texts = (line: Part[] | undefined) =>
  line?.map((part) => part.text).filter((text) => text !== "/");

/** What was in more than one place. */
const moved = (lines: Part[][]) => {
  const parts = lines.flat().filter((part) => part.text !== "/");
  return parts.filter(({ left, text }) =>
    parts.some((other) => other.text === text && other.left !== left),
  );
};

/** Open or close Ask Journl. The calendar is in the header while it is open. */
const setAssistant = (
  context: BrowserContext,
  url: string | undefined,
  chatSidebarOpen: boolean,
) =>
  context.addCookies([
    {
      name: "journl:preferences",
      url,
      value: encodeURIComponent(JSON.stringify({ chatSidebarOpen })),
    },
  ]);

/** Keep the page as the server drew it, until the function is called. */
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

test("a page in a folder loads its whole path at once", async ({
  isMobile,
  page,
}) => {
  const header = await recordHeader(page);
  const run = await holdScripts(page);
  await page.goto(`${home}/pages/${fixtureId(20)}`, { waitUntil: "commit" });
  await expectNoted(header);
  run();
  await expect(pageEditor(page)).toBeEditable();
  await expect.poll(async () => (await header()).crumbs.length).toBe(2);
  const { crumbs: lines } = await header();
  expect(moved(lines)).toEqual([]);
  expect(texts(lines[0])).toEqual(["Personal", "(loading)"]);
  expect(texts(lines[1])).toEqual(
    isMobile
      ? ["Personal", "Browser note 20"]
      : ["Personal", "Browser folder", "Browser note 20"],
  );
  expect(lines).toHaveLength(2);
});

test("the path that the sidebar shows appears without loading", async ({
  isMobile,
  page,
}) => {
  const header = await recordHeader(page);
  await page.goto(`${home}/journal`);
  const open = async (name: string, link = name) => {
    if (isMobile)
      await page
        .getByRole("button", { exact: true, name: "Toggle Sidebar" })
        .first()
        .click();
    const tree = page
      .getByRole("region", { name: "Page tree" })
      .filter({ visible: true });
    await tree.getByRole("link", { exact: true, name: link }).first().click();
    // The next page can replace this one before it was drawn.
    await expect
      .poll(async () => texts((await header()).crumbs.at(-1)))
      .toContain(name);
  };
  await open("Browser folder", "Open Browser folder");
  await open("Browser note 01");
  const path = isMobile
    ? ["Personal", "Browser note 01"]
    : ["Personal", "Browser folder", "Browser note 01"];
  await expect
    .poll(async () => texts((await header()).crumbs.at(-1)))
    .toEqual(path);
  const { crumbs: lines } = await header();
  const opened = lines.slice(
    lines.findIndex((line) => texts(line)?.includes("Browser folder")),
  );
  expect(moved(opened)).toEqual([]);
  expect(opened.map(texts)).toEqual([["Personal", "Browser folder"], path]);
});

const thisYear = new Date().getFullYear();

for (const { day, long, phone } of [
  {
    day: browserFixture.longJournalDate,
    long: "January 1, 2000",
    // There is no room for the workspace beside a year.
    phone: [["(loading)"], ["Jan 1, 2000"]],
  },
  {
    day: `${thisYear}-02-20`,
    long: `February 20, ${thisYear}`,
    phone: [
      ["Personal", "(loading)"],
      ["Personal", "Feb 20"],
    ],
  },
])
  test(`a day in the address is in the first drawing: ${long}`, async ({
    isMobile,
    page,
  }) => {
    const header = await recordHeader(page);
    const run = await holdScripts(page);
    await page.goto(`${home}/journal/${day}`, { waitUntil: "commit" });
    await expectNoted(header);
    run();
    await expect(journalEditor(page, day)).toBeEditable();
    const lines = isMobile ? phone : [["Personal", "Journal", long]];
    await expect
      .poll(async () => (await header()).crumbs.map(texts))
      .toEqual(lines);
    const { actions, crumbs: drawn } = await header();
    // The date takes the place of the shimmer.
    expect(drawn.at(-1)?.map(({ left }) => left)).toEqual(
      drawn[0]?.map(({ left }) => left),
    );
    expect(actions).toHaveLength(1);
    expect(texts(actions[0])).toContain("Today");
  });

test.describe("without a subscription", () => {
  test.use({ journalPagination: true });

  for (const assistant of [true, false])
    test(`the journal waits only for today's date, with Ask Journl ${assistant ? "open" : "closed"}`, async ({
      baseURL,
      context,
      isMobile,
      page,
    }) => {
      if (!isMobile) await page.setViewportSize({ height: 900, width: 1440 });
      await setAssistant(context, baseURL, assistant);
      const header = await recordHeader(page);
      const run = await holdScripts(page);
      await page.goto(`${free}/journal`, { waitUntil: "commit" });
      await expectNoted(header);
      run();
      await expect.poll(async () => (await header()).crumbs.length).toBe(2);
      const { actions, crumbs: lines } = await header();
      expect(lines.map((line) => texts(line)?.slice(0, -1))).toEqual(
        isMobile
          ? [["Personal"], ["Personal"]]
          : [
              ["Personal", "Journal"],
              ["Personal", "Journal"],
            ],
      );
      expect(texts(lines[0])?.at(-1)).toBe("(loading)");
      // The date takes the place of the shimmer.
      expect(lines[1]?.map(({ left }) => left)).toEqual(
        lines[0]?.map(({ left }) => left),
      );
      expect(actions).toHaveLength(1);
      expect(texts(actions[0])).toEqual(
        isMobile
          ? ["Search notes"]
          : assistant
            ? ["Today", "Calendar", "Upgrade"]
            : ["Today", "Upgrade"],
      );
    });

  test("the first frame has everything that the server knows", async ({
    isMobile,
    page,
  }) => {
    const header = await recordHeader(page);
    await page.goto(`${free}/journal`);
    await expect
      .poll(async () => texts((await header()).crumbs.at(-1))?.at(-1))
      .toMatch(/\d/);
    const { actions, crumbs: lines, navigation } = await header();
    expect(moved(lines)).toEqual([]);
    expect(moved(actions)).toEqual([]);
    expect(texts(lines[0])).toContain("Personal");
    // On phones the sidebar is closed, and "Upgrade" is in the account menu.
    if (isMobile) return;
    expect(texts(actions[0])).toContain("Upgrade");
    expect(navigation).toHaveLength(1);
    expect(navigation[0]?.map(({ text }) => text)).toEqual([
      "Personal",
      "Journal",
      "Explore",
    ]);
  });
});

test("the menu of workspaces opens when the page gets ready during the press", async ({
  context,
  baseURL,
  page,
}) => {
  await context.addCookies([
    {
      name: "journl:preferences",
      url: baseURL,
      // The header has the menu while the sidebar is closed.
      value: encodeURIComponent(JSON.stringify({ appSidebarOpen: false })),
    },
  ]);
  // Safari doesn't focus a button that is pressed, and WebKit on Linux does.
  await page.addInitScript(() => {
    addEventListener("mousedown", (event) => event.preventDefault(), true);
  });
  const run = await holdScripts(page);
  await page.goto(`${home}/pages/${fixtureId(20)}`, { waitUntil: "commit" });
  const button = crumbs(page).getByRole("button", {
    name: "Switch workspace, current workspace",
  });
  await button.hover();
  await page.mouse.down();
  run();
  await expect(pageEditor(page)).toBeEditable();
  await page.mouse.up();
  const menu = page.getByRole("dialog", { name: "Workspaces" });
  await expectPanelOpen(menu);
  // A screen reader goes on from the button afterwards.
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
  // But not when the menu opened something else to write in.
  await button.click();
  await expectPanelOpen(menu);
  await menu.getByRole("button", { name: "New workspace" }).click();
  await expect(page.getByRole("textbox", { name: "Name" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button.click();
  await expectPanelOpen(menu);
  await menu.getByRole("button", { exact: true, name: "Personal" }).click();
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
});
