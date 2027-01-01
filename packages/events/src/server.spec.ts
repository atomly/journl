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
import { createEvents, type StreamMessage } from "./server";
import { memoryBroker } from "./testing";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const renamed = defineEvent("page.renamed", z.object({ page: z.string() }));
const moved = defineEvent("page.moved", z.object({ page: z.string() }));
const tx = {};
const settle = () => vi.advanceTimersByTimeAsync(0);

function setUp() {
  const memory = memoryBroker();
  const events = createEvents(memory);
  /** Read a stream like a browser. */
  async function follow(topics: () => Promise<string[]>) {
    const gone = new AbortController();
    const received: StreamMessage[] = [];
    const end = vi.fn();
    void (async () => {
      const stream = events.stream({ signal: gone.signal, topics });
      for await (const message of stream) received.push(message);
      end();
    })();
    onTestFinished(() => gone.abort());
    await settle();
    return {
      end,
      leave: () => gone.abort(),
      /** The pages that the events are about. */
      pages: () =>
        received.flatMap((message) =>
          message.type === "event" ? [message.data] : [],
        ),
      types: () => received.map(({ type }) => type),
    };
  }
  return { ...memory, events, follow };
}

test("an event reaches the people of its topics, and nobody else", async () => {
  const { events, follow } = setUp();
  const [ada, bob, cas] = await Promise.all([
    follow(async () => ["home", "work"]),
    follow(async () => ["work"]),
    follow(async () => ["garden"]),
  ]);
  await events.publish(renamed, { page: "a" }, { to: "home", tx });
  await events.publish(moved, { page: "b" }, { to: ["home", "work"], tx });
  await settle();

  expect(ada?.pages()).toEqual([{ page: "a" }, { page: "b" }]);
  expect(bob?.pages()).toEqual([{ page: "b" }]);
  expect(cas?.types()).toEqual(["ready"]);
});

test("a change that is rolled back tells nobody", async () => {
  const { events, follow } = setUp();
  const ada = await follow(async () => ["home"]);
  const deliver: (() => void)[] = [];
  const open = { commit: (run: () => void) => void deliver.push(run) };
  await events.publish(renamed, { page: "a" }, { to: "home", tx: open });
  await settle();
  expect(ada.pages()).toEqual([]);

  for (const run of deliver) run();
  await settle();
  expect(ada.pages()).toEqual([{ page: "a" }]);
});

test("someone who lost access hears nothing more", async () => {
  const { events, follow } = setUp();
  let topics = ["home", "work"];
  const ada = await follow(async () => topics);

  topics = ["work"];
  await events.publish(renamed, { page: "secret" }, { to: "home", tx });
  await events.publish(renamed, { page: "b" }, { to: "work", tx });
  await settle();
  expect(ada.pages()).toEqual([{ page: "b" }]);
  expect(ada.end).not.toHaveBeenCalled();

  topics = [];
  await events.publish(renamed, { page: "c" }, { to: "work", tx });
  await settle();
  expect(ada.pages()).toEqual([{ page: "b" }]);
  expect(ada.end).toHaveBeenCalled();
});

test("nobody without a topic gets a stream", async () => {
  const { follow } = setUp();
  const nobody = await follow(async () => []);
  expect(nobody.types()).toEqual([]);
  expect(nobody.end).toHaveBeenCalled();
});

test("a stream asks to be replaced, and goes on until it is", async () => {
  const { events, follow } = setUp();
  const ada = await follow(async () => ["home"]);
  await vi.advanceTimersByTimeAsync(50_000);
  expect(ada.types()).toEqual(["ready", "rotate"]);

  await events.publish(renamed, { page: "a" }, { to: "home", tx });
  await settle();
  expect(ada.pages()).toEqual([{ page: "a" }]);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(ada.end).toHaveBeenCalled();
});

test("streams end once the connection is back after a gap, and new ones work", async () => {
  const { connect, disconnect, events, follow } = setUp();
  const before = await follow(async () => ["home"]);
  disconnect();
  await events.publish(renamed, { page: "missed" }, { to: "home", tx });
  connect();
  await settle();
  expect(before.pages()).toEqual([]);
  expect(before.end).toHaveBeenCalled();

  const after = await follow(async () => ["home"]);
  await events.publish(renamed, { page: "a" }, { to: "home", tx });
  await settle();
  expect(after.pages()).toEqual([{ page: "a" }]);
});

test("streams share one connection, and a closed one gets nothing", async () => {
  const { events, follow, listeners } = setUp();
  const [ada, bob] = await Promise.all([
    follow(async () => ["home"]),
    follow(async () => ["home"]),
  ]);
  expect(listeners.size).toBe(1);
  ada?.leave();
  await settle();
  await events.publish(renamed, { page: "a" }, { to: "home", tx });
  await settle();
  expect(ada?.pages()).toEqual([]);
  expect(bob?.pages()).toEqual([{ page: "a" }]);
});

test("a stream waits for the first connection, unless the browser leaves", async () => {
  const { connect, disconnect, follow } = setUp();
  disconnect();
  const ada = await follow(async () => ["home"]);
  const bob = await follow(async () => ["home"]);
  bob.leave();
  await settle();
  expect(ada.types()).toEqual([]);
  expect(bob.end).toHaveBeenCalled();
  connect();
  await settle();
  expect(ada.types()).toEqual(["ready"]);
});

test("a browser that is far behind has to read again", async () => {
  const { events, follow } = setUp();
  let isSlow = false;
  let go = () => {};
  const ada = await follow(async () => {
    if (isSlow) await new Promise<void>((resolve) => (go = resolve));
    return ["home"];
  });
  isSlow = true;
  for (let page = 0; page < 1_100; page++)
    await events.publish(renamed, { page: `${page}` }, { to: "home", tx });
  go();
  await settle();
  expect(ada.end).toHaveBeenCalled();
});

test("a listener on the server hears its event again after a lost connection", async () => {
  const { connect, disconnect, events } = setUp();
  const heard: string[] = [];
  const stop = events.on(renamed, ({ page }) => void heard.push(page));
  await events.publish(renamed, { page: "a" }, { to: "home", tx });
  await events.publish(moved, { page: "b" }, { to: "home", tx });
  await settle();
  disconnect();
  connect();
  await events.publish(renamed, { page: "c" }, { to: "home", tx });
  await settle();
  stop();
  await events.publish(renamed, { page: "d" }, { to: "home", tx });
  await settle();
  expect(heard).toEqual(["a", "c"]);
});

test("one listener that fails does not hurt the others", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const { events } = setUp();
  const heard: string[] = [];
  onTestFinished(
    events.on(renamed, () => {
      throw new Error("Broken");
    }),
  );
  onTestFinished(events.on(renamed, ({ page }) => void heard.push(page)));
  await events.publish(renamed, { page: "a" }, { to: "home", tx });
  await settle();
  expect(heard).toEqual(["a"]);
  expect(log).toHaveBeenCalledOnce();
});

test("data that doesn't fit is refused before it is sent", async () => {
  const { events } = setUp();
  const named = defineEvent(
    "page.named",
    z.object({ name: z.string().min(1) }),
  );
  await expect(
    events.publish(named, { name: "" }, { to: "home", tx }),
  ).rejects.toThrow('Invalid data for "page.named"');
});

test("messages of someone else on the same channel are ignored", async () => {
  const { broker, events, follow } = setUp();
  const ada = await follow(async () => ["home"]);
  for (const message of ["not JSON", "null", '{"type":"revision"}'])
    await broker.publish(message, tx);
  await events.publish(renamed, { page: "a" }, { to: "home", tx });
  await settle();
  expect(ada.types()).toEqual(["ready", "event"]);
});
