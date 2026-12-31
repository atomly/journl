// @vitest-environment jsdom

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createEventStream } from "./sse";

/** The addresses of the streams that are open now. */
const open = new Set<string>();

/** jsdom has no `EventSource`. */
class TestEventSource extends EventTarget {
  readonly url: string;
  constructor(url: string) {
    super();
    this.url = url;
    open.add(url);
  }
  close() {
    open.delete(this.url);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", TestEventSource);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("the open documents share one stream, and it follows them", async () => {
  const subscribe = createEventStream({
    decode: () => undefined,
    url: (documentIds) => documentIds.join(" "),
  });
  const listener = { connection() {}, event() {} };

  const closeMonday = subscribe("monday", listener);
  const closeTuesday = subscribe("tuesday", listener);
  await vi.advanceTimersByTimeAsync(0);
  expect([...open]).toEqual(["monday tuesday"]);

  closeMonday();
  await vi.advanceTimersByTimeAsync(0);
  expect([...open]).toEqual(["tuesday"]);

  const closeWednesday = subscribe("wednesday", listener);
  await vi.advanceTimersByTimeAsync(0);
  expect([...open]).toEqual(["tuesday wednesday"]);

  closeTuesday();
  closeWednesday();
  expect([...open]).toEqual([]);
});
