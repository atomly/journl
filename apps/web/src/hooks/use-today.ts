"use client";

import { useSyncExternalStore } from "react";
import { localDate } from "~/lib/local-date";

/**
 * The reader's current date, such as `2026-01-31`.
 *
 * Only the browser knows it, because the server runs in another time zone. It
 * is empty while the page still shows what the server rendered. It updates at
 * midnight, and when the reader comes back to a device that was asleep.
 */
export function useToday() {
  return useSyncExternalStore(subscribe, readToday, () => "");
}

function readToday() {
  return localDate(new Date());
}

function subscribe(onChange: () => void) {
  let timeoutId: ReturnType<typeof setTimeout>;
  const waitForMidnight = () => {
    const now = new Date();
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    timeoutId = setTimeout(() => {
      onChange();
      waitForMidnight();
    }, midnight.getTime() - now.getTime());
  };
  waitForMidnight();
  window.addEventListener("focus", onChange);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearTimeout(timeoutId);
    window.removeEventListener("focus", onChange);
    document.removeEventListener("visibilitychange", onChange);
  };
}
