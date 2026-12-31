import type { Page, Route } from "@playwright/test";
import { initTRPC, TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import superjson from "superjson";
import { z } from "zod/v4";
import type { RouterOutputs } from "~/trpc";
import { browserFixture, fixtureId } from "../data";

/** Controlled browser-test responses. Never imported by application code. */
export const noteSearchResults: RouterOutputs["notes"]["getSimilarNotes"]["notes"] =
  [
    {
      content: "Synthetic writing about making room for a quieter day.",
      created_at: "2026-01-01T12:00:00Z",
      header: "Controlled result: Browser note 25",
      id: fixtureId(25),
      similarity: 0.95,
      type: "page",
      updated_at: "2026-01-02T12:00:00Z",
      workspaceId: browserFixture.workspaces.owner,
    },
    {
      content: "Synthetic journal result about noticing ordinary details.",
      created_at: "2026-01-01T12:00:00Z",
      date: "2000-01-01",
      id: fixtureId(700),
      similarity: 0.9,
      type: "journal",
      updated_at: "2026-01-02T12:00:00Z",
      workspaceId: browserFixture.workspaces.owner,
    },
  ];
const t = initTRPC.create({ transformer: superjson });
async function respond(
  route: Route,
  router: Parameters<typeof fetchRequestHandler>[0]["router"],
) {
  const request = route.request();
  const response = await fetchRequestHandler({
    createContext: () => ({}),
    endpoint: "/api/trpc",
    req: new Request(request.url(), {
      body: request.postData() ?? undefined,
      headers: request.headers(),
      method: request.method(),
    }),
    router,
  });
  await route.fulfill({
    body: await response.text(),
    headers: Object.fromEntries(response.headers),
    status: response.status,
  });
}

export async function mockNoteSearch(page: Page) {
  let state: "results" | "empty" | "error" | "loading" | "quota" = "results";
  let release: (() => void) | undefined;
  let gate: Promise<void> | undefined;
  let loadingStarted = false;
  await page.route(
    (url) =>
      url.pathname.startsWith("/api/trpc/") &&
      decodeURIComponent(url.pathname.slice("/api/trpc/".length))
        .split(",")
        .includes("notes.getSimilarNotes"),
    async (route) => {
      const mode = state;
      if (mode === "loading") {
        loadingStarted = true;
        await gate;
      }
      await respond(
        route,
        t.router({
          notes: t.router({
            getSimilarNotes: t.procedure
              .input(
                z.object({
                  limit: z.number(),
                  query: z.string(),
                  threshold: z.number(),
                }),
              )
              .query(() => {
                if (mode === "error")
                  throw new TRPCError({
                    code: "INTERNAL_SERVER_ERROR",
                    message: "Controlled search provider unavailable",
                  });
                return {
                  aiUsageLimitReached: mode === "quota",
                  notes: mode === "empty" ? [] : noteSearchResults,
                };
              }),
          }),
          // The editor can request backlinks in the same read batch as search.
          references: t.router({
            listBacklinks: t.procedure.query(
              (): RouterOutputs["references"]["listBacklinks"] => ({
                items: [],
                nextCursor: null,
              }),
            ),
          }),
        }),
      );
    },
  );
  return {
    hasStartedLoading: () => loadingStarted,
    release() {
      release?.();
    },
    set(next: typeof state) {
      release?.();
      state = next;
      if (next === "loading") {
        loadingStarted = false;
        gate = new Promise<void>((resolve) => {
          release = resolve;
        });
      }
    },
  };
}
