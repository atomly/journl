import { EventEmitter } from "node:events";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const server = vi.hoisted(() => ({ isUp: false, tries: [] as number[] }));
vi.mock("pg", () => ({
  Client: class extends EventEmitter {
    async connect() {
      server.tries.push(Date.now());
      if (!server.isUp) throw new Error("The database system is starting up");
    }
    async end() {}
    async query() {}
  },
  escapeIdentifier: (name: string) => name,
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("POSTGRES_URL", "postgresql://localhost/test");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("a database that restarts isn't asked again and again", async () => {
  const { listen } = await import("./client.ts");
  const onConnect = vi.fn();
  const stop = listen("channel", () => {}, onConnect);
  await vi.advanceTimersByTimeAsync(120_000);
  const pauses = server.tries
    .slice(1)
    .map((at, i) => at - (server.tries[i] ?? 0));
  expect(server.tries.length).toBeLessThan(25);
  expect(Math.max(...pauses)).toBeLessThanOrEqual(15_000);
  expect(onConnect).not.toHaveBeenCalled();

  server.isUp = true;
  await vi.advanceTimersByTimeAsync(15_000);
  expect(onConnect).toHaveBeenCalledOnce();
  stop();
});
