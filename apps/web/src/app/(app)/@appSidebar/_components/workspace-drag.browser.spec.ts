import type { Locator, Page } from "@playwright/test";
import { expect, test } from "~/testing/browser/fixtures";
import {
  addPages,
  addWorkspace,
  removeAddedWorkspaces,
} from "~/testing/browser/workspaces";

test.afterEach(({ page }) => removeAddedWorkspaces(page));

const tree = (page: Page) =>
  page.locator("[data-shell-tree-root]").filter({ visible: true });
const line = (page: Page) => page.locator('[data-slot="tree-drop-line"]');
const ghost = (page: Page) => page.locator('[data-slot="tree-drag-label"]');
const row = (page: Page, name: string) =>
  tree(page).locator(`[data-tree-row][data-tree-label="${name}"]`);
const names = (page: Page) =>
  tree(page)
    .locator("[data-tree-row]")
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-tree-label")),
    );
const heading = (page: Page, name: string) =>
  page
    .getByRole("heading", { name: `${name} workspace` })
    .filter({ visible: true });
const icon = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Workspaces" })
    .getByRole("link", { exact: true, name });

async function center(target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error("Not on screen");
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
}

async function pickUp(page: Page, name: string) {
  await expect(row(page, name)).toBeVisible();
  const [x, y] = await center(row(page, name));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 6, { steps: 3 });
  await expect(ghost(page)).toContainText(name);
}

const labelIsOnTop = (page: Page) =>
  ghost(page).evaluate((element: HTMLElement) => {
    const { height, left, top, width } =
      element.children[0]?.getBoundingClientRect() ?? new DOMRect();
    element.style.pointerEvents = "auto";
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    element.style.pointerEvents = "";
    return element.contains(hit);
  });

const moved = (page: Page) =>
  page.waitForResponse((response) => response.url().includes("workspace.move"));

let garden: string;
let work: string;

test.beforeEach(async ({ page }) => {
  garden = (await addWorkspace(page, "Garden", "Sprout")).id;
  work = (await addWorkspace(page, "Work", "BriefcaseBusiness")).id;
  await addPages(page, garden, ["Seed list", "Watering", "Budget"]);
  await addPages(page, work, ["Brief", ["Plans", ["Spring"]], "Notes"]);
  await page.goto(`/w/${garden}/pages`);
});

test("a page is dropped at a place in another workspace in one motion, and undone", {
  tag: "@computer",
}, async ({ page }) => {
  await tree(page).getByRole("link", { name: "Seed list" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${garden}/pages/`));
  const open = page.url();
  await pickUp(page, "Watering");
  await page.mouse.move(...(await center(icon(page, "Work"))), { steps: 5 });
  await expect(heading(page, "Work")).toBeVisible();
  // Only the sidebar shows the other workspace.
  expect(page.url()).toBe(open);
  await expect(line(page)).toBeVisible();

  const box = await row(page, "Notes").boundingBox();
  if (!box) throw new Error("Not on screen");
  await page.mouse.move(box.x + 60, box.y + 2, { steps: 5 });
  await expect(line(page)).toBeVisible();
  const saved = moved(page);
  await page.mouse.up();
  await expect(row(page, "Watering")).toBeVisible();
  await saved;
  await expect(page).toHaveURL(`/w/${work}/pages`);
  await expect
    .poll(() => names(page))
    .toEqual(["Brief", "Plans", "Watering", "Notes"]);
  await expect(heading(page, "Work")).toHaveCount(1);

  await page.getByRole("button", { exact: true, name: "Undo" }).click();
  await expect(page).toHaveURL(open);
  await expect
    .poll(() => names(page))
    .toEqual(["Seed list", "Watering", "Budget"]);
});

test("a page goes back to its workspace after Escape, and when the move fails", {
  tag: "@computer",
}, async ({ page }) => {
  const holdOverWork = async () => {
    await pickUp(page, "Budget");
    await page.mouse.move(...(await center(icon(page, "Work"))), { steps: 5 });
    await expect(heading(page, "Work")).toBeVisible();
  };
  const expectBack = async () => {
    await expect(heading(page, "Garden")).toBeVisible();
    await expect
      .poll(() => names(page))
      .toEqual(["Seed list", "Watering", "Budget"]);
    await expect(page).toHaveURL(`/w/${garden}/pages`);
  };
  await holdOverWork();
  await page.keyboard.press("Escape");
  await expectBack();
  await page.mouse.up();

  await page.route("**/api/trpc/workspace.move**", (route) => route.abort());
  await holdOverWork();
  await page.mouse.up();
  await expect(page.locator('[data-slot="toast"]')).toContainText(
    "Couldn’t move this.",
  );
  await expectBack();
});

test.describe("with a finger", () => {
  test.use({ hasTouch: true, viewport: { height: 844, width: 390 } });
  // An exception: it sends the touches itself, because Playwright can only tap.
  test(
    "a page is dropped in another workspace, or stays where it was",
    { tag: "@computer" },
    async ({ context, page }, info) => {
      const input = await context.newCDPSession(page);
      const touch = (
        type: "touchCancel" | "touchEnd" | "touchMove" | "touchStart",
        at?: readonly [number, number],
      ) =>
        input.send("Input.dispatchTouchEvent", {
          touchPoints: at ? [{ x: at[0], y: at[1] }] : [],
          type,
        });
      /** Hold a page, then slide to the icon of the other workspace. */
      const carry = async (name: string) => {
        await row(page, name).tap({ trial: true });
        const [x, y] = await center(row(page, name));
        await touch("touchStart", [x, y]);
        await expect(ghost(page)).toContainText(name);
        const to = await center(icon(page, "Work"));
        await touch("touchMove", [x, y + 30]);
        await touch("touchMove", to);
        await expect(heading(page, "Work")).toBeVisible();
        // The sidebar covers the screen here, and the label is above it.
        expect(await labelIsOnTop(page)).toBe(true);
      };
      await page
        .getByRole("button", { exact: true, name: "Toggle Sidebar" })
        .tap();

      await carry("Watering");
      await page.screenshot({ path: info.outputPath("carried.png") });
      await touch("touchMove", [380, 20]);
      await touch("touchEnd");
      await expect(heading(page, "Garden")).toBeVisible();
      await expect(ghost(page)).toHaveCount(0);
      expect(await names(page)).toEqual(["Seed list", "Watering", "Budget"]);

      await carry("Watering");
      const box = await row(page, "Notes").boundingBox();
      if (!box) throw new Error("Not on screen");
      await touch("touchMove", [box.x + 60, box.y + 2]);
      await expect(line(page)).toBeVisible();
      await page.screenshot({ path: info.outputPath("placed.png") });
      const saved = moved(page);
      await touch("touchEnd");
      await saved;
      await expect(page).toHaveURL(`/w/${work}/pages`);
      await expect
        .poll(() => names(page))
        .toEqual(["Brief", "Plans", "Watering", "Notes"]);
    },
  );
});
