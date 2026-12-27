// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  afterEach,
  beforeEach,
  expect,
  onTestFinished,
  test,
  vi,
} from "vitest";
import { z } from "zod/v4";
import { defineEvent } from "./index";
import { type Connect, EventsProvider, useEvent } from "./react";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const renamed = defineEvent("page.renamed", z.object({ page: z.string() }));

type Server = Parameters<Connect>[0] & { isClosed: boolean };

/** A tab, and the server's end of each stream that it opened. */
async function openTab() {
  const streams: Server[] = [];
  const heard: string[] = [];
  const onReconnect = vi.fn();
  const connect: Connect = (on) => {
    const stream: Server = { ...on, isClosed: false };
    streams.push(stream);
    return () => {
      stream.isClosed = true;
      // As tRPC does it.
      on.end();
    };
  };
  function Listener() {
    useEvent(renamed, ({ page }) => void heard.push(page));
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <EventsProvider connect={connect} onReconnect={onReconnect}>
        <Listener />
      </EventsProvider>,
    ),
  );
  const close = () => act(async () => root.unmount());
  onTestFinished(close);
  return {
    close,
    heard,
    onReconnect,
    open: () => streams.filter(({ isClosed }) => !isClosed).length,
    send: (stream: Server | undefined, page: string, id = page) =>
      stream?.message({
        data: { page },
        id,
        name: "page.renamed",
        type: "event",
      }),
    streams,
  };
}

function setHidden(hidden: boolean) {
  vi.spyOn(document, "hidden", "get").mockReturnValue(hidden);
  document.dispatchEvent(new Event("visibilitychange"));
}

test("a new stream replaces the old one without a gap or an event twice", async () => {
  const { heard, onReconnect, open, send, streams } = await openTab();
  streams[0]?.message({ type: "ready" });
  send(streams[0], "a");
  streams[0]?.message({ type: "rotate" });
  expect(streams).toHaveLength(2);

  // Both bring what happens now.
  send(streams[0], "b");
  streams[1]?.message({ type: "ready" });
  send(streams[1], "b");
  send(streams[1], "c");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(heard).toEqual(["a", "b", "c"]);
  expect(onReconnect).not.toHaveBeenCalled();
  expect(open()).toBe(1);
  expect(streams).toHaveLength(2);
});

test("a stream that ends before its replacement is ready leaves a gap", async () => {
  const { onReconnect, streams } = await openTab();
  streams[0]?.message({ type: "ready" });
  streams[0]?.message({ type: "rotate" });
  streams[0]?.end();
  expect(onReconnect).not.toHaveBeenCalled();
  streams[1]?.message({ type: "ready" });
  expect(onReconnect).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(streams).toHaveLength(2);
});

test("a stream that the browser reconnected by itself leaves a gap", async () => {
  const { onReconnect, streams } = await openTab();
  streams[0]?.message({ type: "ready" });
  expect(onReconnect).not.toHaveBeenCalled();
  streams[0]?.message({ type: "ready" });
  expect(onReconnect).toHaveBeenCalledOnce();
});

test("a stream that fails is tried again, less often each time", async () => {
  const { onReconnect, streams } = await openTab();
  for (let attempt = 0; attempt < 8; attempt++) {
    streams.at(-1)?.end();
    await vi.advanceTimersByTimeAsync(45_000);
  }
  expect(streams).toHaveLength(9);
  streams.at(-1)?.end();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(streams).toHaveLength(9);
  await vi.advanceTimersByTimeAsync(25_000);
  streams.at(-1)?.message({ type: "ready" });
  expect(onReconnect).toHaveBeenCalledOnce();
});

test.each([
  ["is hidden", () => setHidden(true), () => setHidden(false)],
  [
    "is offline",
    () => {
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      window.dispatchEvent(new Event("offline"));
    },
    () => {
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
      window.dispatchEvent(new Event("online"));
    },
  ],
  [
    "is kept for the back button",
    () => window.dispatchEvent(new Event("pagehide")),
    () => window.dispatchEvent(new Event("pageshow")),
  ],
])(
  "a tab that %s has no stream, and reads again after that",
  async (_, leave, comeBack) => {
    const { onReconnect, open, streams } = await openTab();
    streams[0]?.message({ type: "ready" });
    leave();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(open()).toBe(0);
    expect(streams).toHaveLength(1);

    comeBack();
    expect(streams).toHaveLength(2);
    expect(onReconnect).not.toHaveBeenCalled();
    streams[1]?.message({ type: "ready" });
    expect(onReconnect).toHaveBeenCalledOnce();
  },
);

test("an event from another version is ignored", async () => {
  const { heard, send, streams } = await openTab();
  const [stream] = streams;
  stream?.message({ type: "ready" });
  stream?.message({
    data: { id: 1 },
    id: "1",
    name: "page.renamed",
    type: "event",
  });
  stream?.message({ data: {}, id: "2", name: "page.painted", type: "event" });
  send(stream, "a");
  expect(heard).toEqual(["a"]);
});

test("nothing stays open after the provider is gone", async () => {
  const { close, open, streams } = await openTab();
  streams[0]?.message({ type: "ready" });
  streams[0]?.message({ type: "rotate" });
  await close();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(open()).toBe(0);
  expect(streams).toHaveLength(2);
});
