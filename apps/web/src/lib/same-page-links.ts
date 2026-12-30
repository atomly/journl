"use client";

import { useEffect, useEffectEvent } from "react";

const listeners = new Set<(address: string) => void>();

/** Next.js reports every link here, see `instrumentation-client.ts`. */
export function linkFollowed(href: string) {
  const url = new URL(href, window.location.href);
  const { origin, pathname } = window.location;
  if (url.origin === origin && url.pathname === pathname)
    for (const listener of listeners) listener(url.href);
}

/**
 * Hear when someone follows a link to the page that is already open. Only the
 * address changes then, so nothing opens that could go to the right place.
 * It also hears a link that was followed before.
 */
export function useSamePageLinks(onFollow: (address: string) => void) {
  const heard = useEffectEvent(onFollow);
  useEffect(() => {
    const listener = (address: string) => heard(address);
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, []);
}
