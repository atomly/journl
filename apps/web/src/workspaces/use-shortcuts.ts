"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const onMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/** macOS types accents and symbols with Alt, so workspaces use Control there. */
export function useIsMac() {
  return useSyncExternalStore(subscribe, onMac, () => false);
}

/** The first nine workspaces have a shortcut: how to show it and announce it. */
export function shortcutFor(index: number, mac: boolean) {
  if (index > 8) return;
  return {
    aria: `${mac ? "Control" : "Alt"}+${index + 1}`,
    label: mac ? `⌃${index + 1}` : `Alt+${index + 1}`,
  };
}

/** Which workspace a key press asks for, if any. */
export function shortcutIndex(event: KeyboardEvent, mac: boolean) {
  if (event.metaKey || event.shiftKey || event.repeat) return;
  // An open dialog keeps the focus. Don't pull the page away from under it.
  if (
    event.target instanceof Element &&
    event.target.closest('[role="dialog"], [role="alertdialog"]')
  )
    return;
  const pressed = mac
    ? event.ctrlKey && !event.altKey
    : event.altKey && !event.ctrlKey;
  // `code` is the physical key: Alt can change which character `key` reports.
  const digit = /^Digit([1-9])$/.exec(event.code)?.[1];
  return pressed && digit ? Number(digit) - 1 : undefined;
}
