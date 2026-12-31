import { writeFileSync } from "node:fs";
import { browserFixture } from "~/testing/browser/data";
import { expect, test } from "~/testing/browser/fixtures";
import { addPages, addWorkspace, openNavigation, removeAddedWorkspaces } from "~/testing/browser/workspaces";

test.afterEach(({ page }) => removeAddedWorkspaces(page));
for (const part of [0, 1, 2, 3])
  test(`switch sweep ${part}`, async ({ page, context, isMobile }, info) => {
    test.setTimeout(300_000);
    const { id } = await addWorkspace(page, "Garden", "Sprout");
    await addPages(page, id, ["Seed list"]);
    const until = Date.now() + 200_000;
    const out: string[] = [];
    const save = () => writeFileSync(info.outputPath("sweep.txt"), out.join("\n"));
    for (let n = 0; Date.now() < until; n++) {
      const body = (n * 41 + part * 11 + info.repeatEachIndex * 7) % 600;
      const script = [0, 0, 120, 400][(n + part) % 4] ?? 0;
      const tried = await context.newPage();
      // The headers of the preload come at once, and the end of its text later.
      await tried.addInitScript(({ id, body }) => {
        const real = window.fetch;
        window.fetch = async (input, init) => {
          const response = await real(input, init);
          const url = String(input instanceof Request ? input.url : input);
          const headers = new Headers(init?.headers);
          if (!url.includes(`/w/${id}/journal`) || !headers.has("next-router-prefetch") || headers.has("next-router-segment-prefetch") || !response.body) return response;
          const reader = response.body.getReader();
          const late = new Promise((resolve) => setTimeout(resolve, body));
          let first = true;
          const stream = new ReadableStream({
            async pull(controller) {
              const { done, value } = await reader.read();
              if (!first) await late;
              first = false;
              if (done) return controller.close();
              const half = value.length >> 1;
              controller.enqueue(value.slice(0, half));
              await late;
              controller.enqueue(value.slice(half));
            },
          });
          const slow = new Response(stream, { headers: response.headers, status: response.status });
          Object.defineProperty(slow, "url", { value: response.url });
          return slow;
        };
      }, { body, id });
      const preload = tried.waitForResponse((r) => r.url().includes(`/w/${id}/journal`) && "next-router-prefetch" in r.request().headers());
      await tried.goto(`/w/${browserFixture.workspaces.owner}/journal`);
      await openNavigation(tried, isMobile);
      await preload;
      let answer = () => {};
      const held = new Promise<void>((resolve) => { answer = resolve; });
      const asked: string[] = [];
      await tried.route(() => true, async (route) => {
        const { pathname } = new URL(route.request().url());
        asked.push(pathname.slice(-40));
        if (pathname.startsWith(`/w/${id}/`) || pathname.startsWith("/api/trpc/")) await held;
        else if (pathname.endsWith(".js") && script) await new Promise((resolve) => setTimeout(resolve, script));
        await route.continue().catch(() => {});
      });
      await tried.getByRole("group", { name: "Workspaces" }).getByRole("link", { exact: true, name: "Garden" }).click();
      const start = Date.now();
      const opened = await expect(tried).toHaveURL(`/w/${id}/journal`, { timeout: 7000 }).then(() => true, () => false);
      out.push(`${opened ? "ok" : "STUCK"} n=${n} body=${body} script=${script} after=${Date.now() - start} asked=${asked.filter((x) => x.endsWith(".js")).join(",")}`);
      save();
      if (!opened) {
        await tried.screenshot({ path: info.outputPath("stuck.png") });
        answer();
        const later = await expect(tried).toHaveURL(`/w/${id}/journal`, { timeout: 5000 }).then(() => true, () => false);
        out.push(`after the answer it opened: ${later}`); save();
        throw new Error(out.slice(-2).join(" | "));
      }
      answer();
      await tried.unrouteAll({ behavior: "ignoreErrors" });
      await tried.close();
    }
  });
