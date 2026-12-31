import { type BrowserContext, test as base } from "@playwright/test";

export * from "@playwright/test";

const LATE_MS = 400;
type Lateness = { late: number; mode: string; seed: number };

/**
 * Redraws come late, and a cancelled one still never comes: all of them, those
 * within a second after a press, or half of them by chance.
 */
function drawLate({ late, mode, seed }: Lateness) {
  if (Reflect.get(window, "drawsLate")) return;
  Reflect.set(window, "drawsLate", true);
  const draw = window.requestAnimationFrame.bind(window);
  const stop = window.cancelAnimationFrame.bind(window);
  const waiting = new Map<number, { frame?: number; timer: number }>();
  let last = 0;
  let pressed = Number.NEGATIVE_INFINITY;
  for (const type of ["pointerdown", "touchstart", "mousedown"])
    window.addEventListener(
      type,
      () => {
        pressed = performance.now();
      },
      { capture: true, passive: true },
    );
  let chance = seed;
  const isLate = () => {
    if (mode === "redraws") return true;
    if (mode === "press") return performance.now() - pressed < 1000;
    chance = (chance * 16807) % 2147483647;
    return chance % 2 === 0;
  };
  window.requestAnimationFrame = (step) => {
    const id = ++last;
    const timer = window.setTimeout(
      () => {
        waiting.set(id, {
          frame: draw((time) => {
            waiting.delete(id);
            step(time);
          }),
          timer,
        });
      },
      isLate() ? late : 0,
    );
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

const late = (context: BrowserContext) => {
  // biome-ignore lint/style/noProcessEnv: only for this run.
  const { LATE: mode = "", LATE_SEED: seed = "1" } = process.env;
  if (!["redraws", "press", "chance"].includes(mode)) return;
  return context.addInitScript(drawLate, {
    late: LATE_MS,
    mode,
    seed: Number(seed) * 7919,
  });
};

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
