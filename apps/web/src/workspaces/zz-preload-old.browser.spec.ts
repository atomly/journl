import { createServer, request as ask } from "node:http";
import type { AddressInfo } from "node:net";
import { writeFileSync } from "node:fs";
import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";
import { addPages, addWorkspace, openNavigation, removeAddedWorkspaces } from "~/testing/browser/workspaces";

const waitsForEnd = false;
test.afterEach(({ page }) => removeAddedWorkspaces(page));
for (const part of [0, 1, 2, 3])
  test(`a switch after a slow preload ${part}`, async ({ page, context, isMobile, baseURL }, info) => {
    test.setTimeout(200_000);
    const { id } = await addWorkspace(page, "Garden", "Sprout");
    await addPages(page, id, ["Seed list"]);
    let body = 0;
    // Passes a preload on, with the second half of its text later.
    const app = new URL(baseURL ?? "");
    const slow = createServer((from, to) => {
      const { host: _, ...headers } = from.headers;
      ask({ headers: { ...headers, host: app.host }, hostname: app.hostname, method: from.method, path: from.url, port: app.port }, (answer) => {
        const parts: Buffer[] = [];
        answer.on("data", (part) => parts.push(part));
        answer.on("end", () => {
          const all = Buffer.concat(parts);
          to.writeHead(answer.statusCode ?? 500, answer.headers);
          to.write(all.subarray(0, all.length >> 1));
          setTimeout(() => to.end(all.subarray(all.length >> 1)), body);
        });
      }).end();
    });
    await new Promise<void>((resolve) => slow.listen(0, "127.0.0.1", resolve));
    const { port } = slow.address() as AddressInfo;
    const out: string[] = [];
    const until = Date.now() + 90_000;
    try {
      for (let n = 0; Date.now() < until; n++) {
        body = (n * 41 + part * 11) % 600;
        const tried = await context.newPage();
        await tried.route((url) => url.pathname === `/w/${id}/journal`, async (route) => {
          const headers = route.request().headers();
          if (!("next-router-prefetch" in headers) || "next-router-segment-prefetch" in headers) return route.fallback();
          const { pathname, search } = new URL(route.request().url());
          await route.continue({ url: `http://127.0.0.1:${port}${pathname}${search}` });
        });
        let ended = 0;
        const preload = tried
          .waitForResponse((r) => r.url().includes(`/w/${id}/journal`) && "next-router-prefetch" in r.request().headers())
          .then(async (response) => {
            const end = response.finished().then(() => { ended = Date.now(); });
            if (waitsForEnd) await end;
          });
        await tried.goto(`/w/${browserFixture.workspaces.owner}/journal`);
        await openNavigation(tried, isMobile);
        await preload;
        let answer = () => {};
        const held = new Promise<void>((resolve) => { answer = resolve; });
        await tried.route((url) => url.pathname.startsWith(`/w/${id}/`) || url.pathname.startsWith("/api/trpc/"), async (route) => {
          if ("next-router-prefetch" in route.request().headers()) return route.fallback();
          await held;
          await route.continue().catch(() => {});
        });
        await tried.getByRole("group", { name: "Workspaces" }).getByRole("link", { exact: true, name: "Garden" }).click();
        const tapped = Date.now();
        const opened = await expect(tried).toHaveURL(`/w/${id}/journal`, { timeout: 5000 }).then(() => true, () => false);
        out.push(`${opened ? "ok" : "STUCK"} n=${n} body=${body} end-tap=${ended ? ended - tapped : "later"}`);
        writeFileSync(info.outputPath("sweep.txt"), out.join("\n"));
        answer();
        if (!opened) throw new Error(`after ${n} good switches: ${out.at(-1)}`);
        await tried.unrouteAll({ behavior: "ignoreErrors" });
        await tried.close();
      }
      test.info().annotations.push({ type: "switches", description: String(out.length) });
      console.log(`${info.title} ${info.project.name}: ${out.length} switches, none stuck`);
    } finally {
      slow.closeAllConnections();
      slow.close();
    }
  });
