"use client";

import { useSyncExternalStore } from "react";
import { localDate } from "~/lib/local-date";

/**
 * The reader's current date, such as `2026-01-31`.
 *
 * Only the browser knows it, because the server runs in another time zone. It
 * is empty while the page still shows what the server rendered. It updates
 * when the reader comes back to a tab left open overnight, and not at midnight,
 * so the journal does not move under someone who is writing.
 */
export function useToday() {
  return useSyncExternalStore(subscribe, readToday, () => "");
}

function readToday() {
  return localDate(new Date());
}

function subscribe(onChange: () => void) {
  window.addEventListener("focus", onChange);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    window.removeEventListener("focus", onChange);
    document.removeEventListener("visibilitychange", onChange);
  };
}
