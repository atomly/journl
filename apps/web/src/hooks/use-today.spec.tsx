// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { useToday } from "./use-today";

function Today() {
  return useToday();
}

test("a new day starts at midnight, or when the device wakes up after it", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ now: new Date(2026, 11, 30, 23, 59) });
  const container = document.createElement("div");
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  await act(() => root.render(<Today />));
  expect(container.textContent).toBe("2026-12-30");

  await act(() => vi.advanceTimersByTime(60_000));
  expect(container.textContent).toBe("2026-12-31");

  // Timers stand still while a device sleeps.
  vi.setSystemTime(new Date(2027, 0, 1, 8));
  expect(container.textContent).toBe("2026-12-31");
  await act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(container.textContent).toBe("2027-01-01");
});
