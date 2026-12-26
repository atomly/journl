import { afterEach, vi } from "vitest";

const running = vi.hoisted((): Promise<unknown>[] => []);

/** There is no response in a test, so the work after one starts at once. */
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => Promise<unknown>) => void running.push(task()),
}));

/** Resolves when the work that waits for a response is done. */
export const afterResponse = () => Promise.all(running.splice(0));

afterEach(async () => void (await afterResponse()));
