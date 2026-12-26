import { expect, test, vi } from "vitest";
import { GET, POST } from "./route";

vi.mock("~/env", () => ({ env: { NODE_ENV: "test" } }));
vi.mock("~/auth/server", () => ({
  auth: { api: { getSession: async () => ({ user: { id: "ada" } }) } },
}));
vi.mock("~/trpc", async () => {
  const { createTRPCRouter, createTRPCContext, publicProcedure } =
    await vi.importActual<typeof import("~/trpc/trpc")>("~/trpc/trpc");
  return {
    apiRouter: createTRPCRouter({ ping: publicProcedure.query(() => "pong") }),
    createTRPCContext,
  };
});
vi.mock("@acme/db/client", () => ({ db: {} }));

test.each([
  "document.commit",
  "document.open",
  "document.sync",
  "journal.open",
])(
  "a tab from before the last deployment that calls %s is asked to reload",
  async (path) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await POST(
      new Request(`https://journl.example/api/trpc/${path}?batch=1`, {
        body: JSON.stringify({ 0: { json: { documentId: "1", protocol: 3 } } }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      }) as Parameters<typeof POST>[0],
    );
    // Protocol 3 shows its reload message for this code.
    expect(await response.json()).toMatchObject([
      { error: { json: { data: { code: "PRECONDITION_FAILED" } } } },
    ]);
    log.mockRestore();
  },
);

test("a tab that only reads is asked to reload once its events are gone", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  // It reads the note once when the connection drops, see `live-document.ts`.
  const input = encodeURIComponent(JSON.stringify({ 0: { json: {} } }));
  const response = await GET(
    new Request(
      `https://journl.example/api/trpc/document.read?batch=1&input=${input}`,
    ) as Parameters<typeof GET>[0],
  );
  expect(await response.json()).toMatchObject([
    { error: { json: { data: { code: "PRECONDITION_FAILED" } } } },
  ]);
  log.mockRestore();
});
