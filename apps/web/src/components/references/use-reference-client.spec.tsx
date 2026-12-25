// @vitest-environment jsdom

import type { KnownPreview, ReferenceClient } from "@acme/references";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { useReferenceClient } from "./use-reference-client";

const load = vi.fn();
vi.mock("~/workspaces/navigation", () => ({ useWorkspaceRouter: () => ({}) }));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    references: {
      getPreviews: {
        queryKey: (input: unknown) => ["previews", input],
        queryOptions: (input: unknown) => ({
          queryFn: load,
          queryKey: ["previews", input],
        }),
      },
    },
  }),
}));

const target = { documentId: "garden", kind: "document" } as const;

const named = (title: string, metadataUpdatedAt: string): KnownPreview => ({
  preview: { kind: "page", metadataUpdatedAt, status: "ready", title },
  readAt: Date.now(),
});

async function setUp() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  load.mockReset();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const root = createRoot(document.createElement("div"));
  let client: ReferenceClient | undefined;
  function Capture() {
    client = useReferenceClient();
    return null;
  }
  await act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <Capture />
      </QueryClientProvider>,
    ),
  );
  onTestFinished(async () => {
    await act(() => root.unmount());
    queryClient.clear();
    vi.unstubAllGlobals();
  });
  if (!client?.subscribePreview || !client.readPreview)
    throw new Error("No client");
  const { readPreview, subscribePreview } = client;
  return { queryClient, readPreview, subscribePreview };
}

test("a name that came with the note is not asked for again, and later changes arrive", async () => {
  const { queryClient, readPreview, subscribePreview } = await setUp();
  const known = named("Garden", "2026-04-10");
  expect(readPreview(target, known)?.title).toBe("Garden");

  const heard = vi.fn();
  onTestFinished(subscribePreview(target, heard, known));
  expect(heard).toHaveBeenLastCalledWith(known.preview);
  expect(load).not.toHaveBeenCalled();

  const { preview } = named("Balcony", "2026-04-11");
  load.mockResolvedValue({ items: [{ preview, target }] });
  await queryClient.invalidateQueries({ queryKey: ["previews"] });
  await vi.waitFor(() => expect(heard).toHaveBeenLastCalledWith(preview));
});

test("a name that came with the note does not stand in for the whole preview", async () => {
  const { queryClient, subscribePreview } = await setUp();
  onTestFinished(
    subscribePreview(target, vi.fn(), named("Garden", "2026-04-10")),
  );
  const { preview } = named("Garden", "2026-04-10");
  const whole = {
    items: [{ preview: { ...preview, excerpt: "Peas" }, target }],
  };
  load.mockResolvedValue(whole);
  // Explore shows the excerpt, and asks for the preview in this way.
  const shown = await queryClient.fetchQuery({
    queryFn: load,
    queryKey: ["previews", { targets: [target] }],
    staleTime: 30_000,
  });
  expect(shown).toEqual(whole);
});

test("the newest name shows, whether it is cached or came with the note", async () => {
  const { readPreview, subscribePreview } = await setUp();
  const older = named("Garden", "2026-04-10");
  const newer = named("Balcony", "2026-04-11");
  onTestFinished(subscribePreview(target, vi.fn(), older));
  expect(readPreview(target, newer)?.title).toBe("Balcony");
  onTestFinished(subscribePreview(target, vi.fn(), newer));
  // The reader goes back to a note that was loaded before the change.
  expect(readPreview(target, older)?.title).toBe("Balcony");
});

test("a reference that came without a name asks for it", async () => {
  const { readPreview, subscribePreview } = await setUp();
  const { preview } = named("Garden", "2026-04-10");
  load.mockResolvedValue({ items: [{ preview, target }] });
  expect(readPreview(target)).toBeUndefined();
  const heard = vi.fn();
  onTestFinished(subscribePreview(target, heard));
  await vi.waitFor(() => expect(heard).toHaveBeenLastCalledWith(preview));
});
