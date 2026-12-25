import { expect, test, vi } from "vitest";
import { POST } from "./route";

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

test.each(["document.open", "document.sync", "journal.open"])(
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
