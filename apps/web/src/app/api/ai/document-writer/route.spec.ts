import { UsageLimitError } from "@acme/db/usage";
import { beforeEach, expect, test, vi } from "vitest";
import { testWorkspace } from "~/testing/workspace";

const mocks = vi.hoisted(() => ({
  document: vi.fn(),
  open: vi.fn(),
  page: vi.fn(),
  quota: vi.fn(),
  session: vi.fn(),
  stream: vi.fn(),
}));
vi.mock("~/model/workspace", () => ({
  listWorkspaces: async () => [testWorkspace, otherWorkspace],
}));
vi.mock("~/auth/server", () => ({ getSession: mocks.session }));
vi.mock("@acme/db/client", () => ({
  db: {
    query: {
      Document: { findFirst: mocks.document },
      Page: { findFirst: mocks.page },
    },
  },
}));
vi.mock("@acme/db/usage", async (original) => ({
  ...(await original<typeof import("@acme/db/usage")>()),
  assertUsageQuota: mocks.quota,
}));
vi.mock("~/ai/server/document-writer", () => ({
  streamDocumentWriter: mocks.stream,
}));
vi.mock("~/documents/editor-server", () => ({
  editorServer: { open: mocks.open },
  RunSavedError: class RunSavedError extends Error {},
}));
vi.mock("~/env", () => ({ env: { NODE_ENV: "test" } }));

import { DocumentError } from "@acme/better-editor/collaboration/document-transport";
import { RunSavedError } from "~/documents/editor-server";
import { documentProtocol } from "~/documents/protocol";
import { POST } from "./route";

const owner = { id: "owner", name: "Owner" };
const otherWorkspace = { id: crypto.randomUUID(), name: "Work" };
const input = {
  blocks: [{ content: "Unsaved draft", id: "a", type: "paragraph" }],
  instruction: "Improve the phrasing",
  scope: "document",
  targetEditor: "page:00000000-0000-4000-8000-000000000001",
  workspace: { activeId: testWorkspace.id, readFrom: "all" },
};
const request = (body: unknown = input, signal?: AbortSignal) =>
  new Request("http://localhost/api/ai/document-writer", {
    body: JSON.stringify(body),
    method: "POST",
    signal,
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ user: owner });
  mocks.quota.mockResolvedValue(undefined);
  mocks.page.mockResolvedValue({ id: input.targetEditor.slice(5) });
  mocks.document.mockResolvedValue({ id: "document" });
  mocks.stream.mockResolvedValue(new Response("generation"));
});

test("requires authentication before quota, document lookup, or generation", async () => {
  mocks.session.mockResolvedValue(null);
  expect((await POST(request())).status).toBe(401);
  expect(mocks.quota).not.toHaveBeenCalled();
  expect(mocks.page).not.toHaveBeenCalled();
  expect(mocks.stream).not.toHaveBeenCalled();
});

test("enforces quota before running the model", async () => {
  mocks.quota.mockRejectedValue(
    new UsageLimitError({
      canUse: false,
      currentUsageUsd: 1,
      periodEnd: null,
      quotaUsd: 1,
      remainingQuotaUsd: 0,
      subscriptionType: "free",
      usagePeriodId: "period",
    }),
  );
  const response = await POST(request());
  expect(response.status).toBe(429);
  expect(await response.json()).toMatchObject({ code: "USAGE_QUOTA_EXCEEDED" });
  expect(mocks.page).not.toHaveBeenCalled();
  expect(mocks.stream).not.toHaveBeenCalled();
});

test("binds page edit access and usage to the authenticated user and forwards cancellation", async () => {
  const req = request();
  expect((await POST(req)).status).toBe(200);
  expect(mocks.page.mock.calls[0]?.[0].where).toEqual({
    id: input.targetEditor.slice(5),
    user_id: owner.id,
    workspace_id: testWorkspace.id,
  });
  expect(mocks.quota).toHaveBeenCalledWith(expect.anything(), owner.id);
  expect(mocks.stream).toHaveBeenCalledWith(
    expect.objectContaining({
      request: expect.objectContaining(input),
      signal: req.signal,
      user: owner,
    }),
  );
});

test("hides unavailable and other-owner pages without generating content", async () => {
  mocks.page.mockResolvedValue(undefined);
  expect((await POST(request())).status).toBe(404);
  expect(mocks.stream).not.toHaveBeenCalled();
});

test("supports an authenticated user's empty journal day without creating rows", async () => {
  expect(
    (
      await POST(
        request({
          ...input,
          blocks: [],
          targetEditor: "journal-entry:2026-11-05",
        }),
      )
    ).status,
  ).toBe(200);
  expect(mocks.page).not.toHaveBeenCalled();
  expect(mocks.stream).toHaveBeenCalledWith(
    expect.objectContaining({ user: owner }),
  );
});

test("rejects malformed JSON and client execution overrides before lookup", async () => {
  expect(
    (await POST(new Request("http://localhost", { body: "{", method: "POST" })))
      .status,
  ).toBe(400);
  expect((await POST(request({ ...input, tools: {} }))).status).toBe(400);
  expect(mocks.page).not.toHaveBeenCalled();
  expect(mocks.stream).not.toHaveBeenCalled();
});

test("does not start generation for an aborted request", async () => {
  const controller = new AbortController();
  controller.abort();
  expect((await POST(request(input, controller.signal))).status).toBe(499);
  expect(mocks.stream).not.toHaveBeenCalled();
});

test("writes to the saved document on the server", async () => {
  const saved = [{ content: "Saved", id: "a", type: "paragraph" }];
  let blocks = saved;
  const update = vi.fn();
  mocks.open.mockResolvedValue({ getBlocks: () => blocks, update });
  const runId = "00000000-0000-4000-8000-000000000003";
  const body = {
    ...input,
    blocks: [],
    saveTo: {
      documentId: "00000000-0000-4000-8000-000000000002",
      protocol: documentProtocol,
      runId,
    },
  };
  const req = request(body);
  expect((await POST(req)).status).toBe(200);
  const options = mocks.stream.mock.calls[0]?.[0];
  expect(options.request.blocks).toEqual(saved);
  expect(mocks.open).toHaveBeenCalledWith(
    body.saveTo.documentId,
    expect.objectContaining({
      run: { id: runId, signal: req.signal },
      userId: owner.id,
    }),
  );
  expect(await options.commit([])).toEqual({ changed: false });
  expect(update).toHaveBeenCalledWith([]);
  update.mockImplementationOnce(async () => {
    blocks = [...saved];
  });
  expect(await options.commit([])).toEqual({ changed: true });
  // An earlier try of the same run is saved, and its answer was lost.
  update.mockRejectedValueOnce(new RunSavedError());
  expect(await options.commit([])).toEqual({ changed: true });

  expect(mocks.document.mock.calls[0]?.[0].where).toEqual({
    id: body.saveTo.documentId,
    workspace_id: testWorkspace.id,
  });
  mocks.document.mockResolvedValueOnce(undefined);
  expect((await POST(request(body))).status).toBe(404);
  expect(mocks.open).toHaveBeenCalledOnce();

  mocks.open.mockRejectedValue(new DocumentError("missing"));
  expect((await POST(request(body))).status).toBe(404);
  const outdated = { ...body.saveTo, protocol: documentProtocol - 1 };
  expect((await POST(request({ ...body, saveTo: outdated }))).status).toBe(412);
  expect(mocks.stream).toHaveBeenCalledOnce();
});

test.each([
  { activeId: testWorkspace.id, readFrom: [otherWorkspace.id] },
  { activeId: crypto.randomUUID(), readFrom: "all" },
  { activeId: testWorkspace.id, readFrom: [] },
])(
  "rejects unselected or foreign write targets before generation",
  async (workspace) => {
    expect((await POST(request({ ...input, workspace }))).status).toBe(403);
    expect(mocks.open).not.toHaveBeenCalled();
    expect(mocks.page).not.toHaveBeenCalled();
    expect(mocks.stream).not.toHaveBeenCalled();
  },
);
