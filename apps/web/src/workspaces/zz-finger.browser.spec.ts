import { writeFileSync } from "node:fs";
import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";

test.use({ hasTouch: true });
for (const how of ["keyboard", "finger 0", "finger 60", "finger 120", "finger 180", "finger 240", "rest"])
  test(`menu of a moving row, ${how}`, async ({ page, isMobile }, info) => {
    test.skip(!isMobile);
    const title = `Slide ${how} ${info.repeatEachIndex}`;
    const made = await page.request.post("/api/trpc/tree.createPage", {
      data: { json: { destination: { parent_node_id: null }, title } },
      headers: { "x-workspace-id": browserFixture.workspaces.owner },
    });
    expect(made.ok(), await made.text()).toBe(true);
    await page.goto(`/w/${browserFixture.workspaces.owner}/journal`);
    await expect(page.locator("[data-journal-day]").first()).toBeVisible();
    const sheet = page.getByRole("dialog", { name: "Notebook navigation" });
    const toggle = page.locator("header").getByRole("button", { exact: true, name: "Toggle Sidebar" });
    const actions = page.getByRole("button", { exact: true, name: `Actions for ${title}` });
    await toggle.click();
    await expect(actions).toBeVisible();
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Close navigation" }).click();
    await expect(sheet).toHaveCount(0);
    await page.evaluate((title) => {
      const w = window as any; w.rec = []; const t0 = performance.now(); let was = "";
      const log = (x: string) => w.rec.push(`${Math.round(performance.now() - t0)} ${x}`);
      for (const type of ["touchstart", "pointerdown", "pointerup", "click", "keydown"]) window.addEventListener(type, (e: any) => log(`${type} ${(e.target.getAttribute?.("aria-label") ?? e.target.textContent ?? "").slice(0, 24)}`), true);
      const look = () => {
        const a = [...document.querySelectorAll("button")].find((x) => x.getAttribute("aria-label") === `Actions for ${title}`)?.getBoundingClientRect();
        const m = document.querySelector("[role=menu]")?.getBoundingClientRect();
        const now = `button ${a ? Math.round(a.top) : "-"} menu ${m ? `${Math.round(m.top)}-${Math.round(m.bottom)}` : "-"}`;
        if (now !== was) log(now); was = now; requestAnimationFrame(look);
      }; look();
    }, title);
    await toggle.click();
    if (how === "keyboard") { await expect(sheet).toBeVisible(); await actions.focus(); await actions.press("Enter"); }
    else {
      await page.waitForTimeout(how === "rest" ? 800 : Number(how.split(" ")[1]));
      const p = await actions.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.left + 22, y: r.top + 22 }; });
      if (p.y < 660) await page.touchscreen.tap(p.x, p.y);
      else await page.evaluate((y) => (window as any).rec.push(`button still below the screen at ${y}`), p.y);
    }
    await page.waitForTimeout(2500);
    writeFileSync(info.outputPath("rec.txt"), (await page.evaluate(() => (window as any).rec)).join("\n"));
  });
