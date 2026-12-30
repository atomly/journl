// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { scrollNearEdge } from "./scroll-near-edge";

let draw: FrameRequestCallback | undefined;
let page: HTMLElement;
let note: HTMLElement;

beforeEach(() => {
  draw = undefined;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    draw = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    draw = undefined;
  });
  page = document.createElement("div");
  page.style.overflowY = "auto";
  Object.defineProperties(page, {
    clientHeight: { value: 400 },
    scrollHeight: { value: 9000 },
  });
  page.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400);
  // Safari keeps only whole pixels.
  let top = 0;
  Object.defineProperty(page, "scrollTop", {
    get: () => top,
    set: (value: number) => {
      top = Math.trunc(value);
    },
  });
  note = page.appendChild(document.createElement("div"));
  document.body.append(page);
});

afterEach(() => {
  page.remove();
  vi.unstubAllGlobals();
});

/** Draw frames for one second, and return how far the page went. */
function scrollForOneSecond(framesPerSecond: number) {
  const before = page.scrollTop;
  for (let frame = 0; frame <= framesPerSecond; frame += 1)
    draw?.(5000 + (frame * 1000) / framesPerSecond);
  return page.scrollTop - before;
}

test.each([
  [10, 400, 960],
  [60, 400, 960],
  [120, 400, 960],
  [240, 400, 960],
  // Barely near the edge, where a frame is less than a pixel.
  [60, 353, 20],
  [240, 353, 20],
])(
  "at %i frames per second and a height of %i, the page goes %i pixels",
  (framesPerSecond, y, distance) => {
    scrollNearEdge(note).move(y);
    expect(
      Math.abs(scrollForOneSecond(framesPerSecond) - distance),
    ).toBeLessThanOrEqual(1);
  },
);

test("the page goes up near the top, and rests away from the edges", () => {
  page.scrollTop = 5000;
  const edge = scrollNearEdge(note);
  edge.move(0);
  expect(Math.abs(scrollForOneSecond(60) + 960)).toBeLessThanOrEqual(1);
  edge.move(200);
  expect(scrollForOneSecond(60)).toBe(0);
  expect(draw).toBeDefined();
});

test("the page doesn't jump after a long pause", () => {
  scrollNearEdge(note).move(400);
  draw?.(1000);
  draw?.(61_000);
  expect(page.scrollTop).toBeLessThan(200);
});

test("nothing moves after the end", () => {
  const edge = scrollNearEdge(note);
  edge.move(400);
  edge.stop();
  expect(draw).toBeUndefined();
});
