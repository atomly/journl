import { test as base, type BrowserContext } from "@playwright/test";

export * from "@playwright/test";

const LATE_MS = 400;

/** Every redraw comes late, and a cancelled one still never comes. */
function drawLate(late: number) {
  if (Reflect.get(window, "drawsLate")) return;
  Reflect.set(window, "drawsLate", true);
  const draw = window.requestAnimationFrame.bind(window);
  const stop = window.cancelAnimationFrame.bind(window);
  const waiting = new Map<number, { frame?: number; timer: number }>();
  let last = 0;
  window.requestAnimationFrame = (step) => {
    const id = ++last;
    const timer = window.setTimeout(() => {
      waiting.set(id, {
        frame: draw((time) => {
          waiting.delete(id);
          step(time);
        }),
        timer,
      });
    }, late);
    waiting.set(id, { timer });
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    const found = waiting.get(id);
    if (!found) return;
    waiting.delete(id);
    window.clearTimeout(found.timer);
    if (found.frame !== undefined) stop(found.frame);
  };
}

const late = (context: BrowserContext) =>
  // biome-ignore lint/style/noProcessEnv: only for this run.
  process.env.LATE === "redraws"
    ? context.addInitScript(drawLate, LATE_MS)
    : undefined;

/** Playwright's own test, with late redraws in every page of every context. */
export const test = base.extend<object, object>({
  browser: [
    async ({ browser }, use) => {
      const open = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const context = await open(options);
        await late(context);
        return context;
      };
      await use(browser);
    },
    { scope: "worker" },
  ],
  context: async ({ context }, use) => {
    await late(context);
    await use(context);
  },
});
