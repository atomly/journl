import { writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { browserFixture } from "~/testing/browser/data";
import { expect, expectSaved, journalEditor, test } from "~/testing/browser/fixtures";
import { settle } from "~/testing/browser/writing";
const home = `/w/${browserFixture.workspaces.owner}`;
const DAY = 86_400_000;
const local = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
async function record(page: Page) {
  await page.addInitScript(() => {
    const w = window as any; const rec: string[] = []; w.rec = rec; const t0 = performance.now();
    const say = (s: string) => { if (w.go) rec.push(`${Math.round(performance.now() - t0)} ${s}`); };
    const by = () => (new Error().stack ?? "").split("\n").slice(2, 7).map((l) => l.replace(/https?:\/\/[^/]+\/_next\/static\/chunks\//, "").trim()).join(" < ");
    const p = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop")!;
    Object.defineProperty(Element.prototype, "scrollTop", { ...p, set(v) { const a = p.get!.call(this); p.set!.call(this, v); say(`SET ${a} -> ${v} = ${p.get!.call(this)} ${by()}`); } });
    const to = Element.prototype.scrollTo; Element.prototype.scrollTo = function (this: Element, ...a: any[]) { const b = p.get!.call(this); (to as any).apply(this, a); say(`TO ${b} -> ${JSON.stringify(a)} = ${p.get!.call(this)} ${by()}`); } as any;
    let was = "";
    setInterval(() => {
      const s = document.querySelector("[data-app-container]"); const l = document.querySelector("[data-journal-list]");
      const now = `scroll=${s ? p.get!.call(s) : "-"} up=${[...(l?.querySelectorAll("button") ?? [])].filter((b) => /^Upcoming/.test(b.textContent ?? "")).length} days=${[...document.querySelectorAll("[data-journal-day]")].slice(0, 4).map((d) => `${d.getAttribute("data-journal-day")!.slice(5)}@${Math.round(d.getBoundingClientRect().top)}`).join(" ")}`;
      if (now !== was) say(now); was = now;
    }, 2);
  });
}
for (const [name, ahead] of [["none", 0], ["far", 2000], ["tomorrow", 1]] as const)
  test(`midnight ${name}`, async ({ page, isMobile }, info) => {
    const now = Date.now();
    if (ahead) { const date = local(now + ahead * DAY); await page.goto(`${home}/journal/${date}`); await expect(journalEditor(page, date)).toBeEditable(); await journalEditor(page, date).fill("Planned"); await expectSaved(page); }
    await record(page);
    await page.goto(`${home}/journal`);
    const opened = page.locator(`[data-journal-day="${local(now)}"]`);
    await expect(opened.getByRole("textbox")).toBeEditable();
    if (ahead) await expect(page.getByRole("button", { name: /^Upcoming/ })).toBeVisible();
    await settle(page);
    const top = async () => (await opened.boundingBox())?.y;
    const before = await top();
    await page.evaluate(() => { (window as any).go = true; });
    await page.clock.setFixedTime(now + DAY);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.locator(`[data-journal-day="${local(now + DAY)}"]`)).toBeAttached();
    await page.waitForTimeout(800);
    const after = await top();
    writeFileSync(info.outputPath("rec.txt"), `MID ${info.project.name} ${name} ${before} -> ${after} hidden=${await page.locator("header[data-hidden]").getAttribute("data-hidden")}\n${(await page.evaluate(() => (window as any).rec.join("\n")))}\nEND`);
  });
