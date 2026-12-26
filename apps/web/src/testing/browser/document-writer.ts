import { randomUUID } from "node:crypto";
import { createDocumentClient } from "@acme/better-editor/collaboration";
import { openReplica } from "@acme/better-editor/engine/collaboration";
import {
  type DocumentBlock,
  type DocumentOperation,
  parseBlock,
  type ReferenceProps,
} from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import {
  type APIRequestContext,
  type APIResponse,
  expect,
  type Page,
} from "@playwright/test";
import { browserFixture } from "./data";
import { documentApi } from "./fixtures";
import { pageEditor } from "./writing";

/** What a reader without anything has. */
const NOTHING = "AA==";

const { version } = createDocumentClient({
  definition: journlDocument,
  url: "/api/documents",
});

async function answerOf(response: APIResponse) {
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()).result.data.json;
}

/** Send what a browser sends when it reads or saves. */
async function send(request: APIRequestContext, address: string, body: object) {
  const session = await request.get("/api/auth/get-session");
  const account = (await session.json()).user.id;
  const response = await request.post(address, {
    data: { account, version, ...body },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

/** Rename a page without a browser, like another device. */
export async function renameNote(
  page: Page,
  note: { documentId: string },
  titles: { replaces: string; title: string },
) {
  const { saved } = await send(page.request, documentApi.rename, {
    documentId: note.documentId,
    id: randomUUID(),
    ...titles,
  });
  expect(saved).toBe(true);
}

/** A note as another device sees it. */
async function openDocument(request: APIRequestContext, documentId: string) {
  const { revision, update } = await send(request, documentApi.read, {
    documentId,
    stateVector: NOTHING,
  });
  const note = openReplica({
    definition: journlDocument,
    update: Buffer.from(update, "base64"),
  });
  return { note, revision, state: update };
}

/**
 * Edit a saved document without a browser, like an agent or another device.
 *
 * Open tabs receive the result through their live connection.
 */
export async function writeToDocument(
  request: APIRequestContext,
  documentId: string,
  edit: (blocks: readonly DocumentBlock[]) => DocumentOperation[],
  id: string = randomUUID(),
): Promise<{ revision: number }> {
  const { note, revision, state } = await openDocument(request, documentId);
  const change = note.edit(edit(note.blocks()));
  note.destroy();
  if (!change) throw new Error("The edit changes nothing");
  const receipt = await send(request, documentApi.save, {
    base: revision,
    baseState: state,
    documentId,
    id,
    stateVector: NOTHING,
    update: Buffer.from(change).toString("base64"),
  });
  expect(receipt.saved).toBe(true);
  return receipt.latest;
}

/** The document of the open page, or of one day in the journal. */
export async function documentOf(page: Page, date?: string): Promise<string> {
  const { pathname } = new URL(page.url());
  const workspace = /^\/w\/([^/]+)/.exec(pathname)?.[1];
  const id = /\/pages\/([^/]+)$/.exec(pathname)?.[1];
  if (!date && !id) throw new Error(`${pathname} is not a page`);
  const answer = await answerOf(
    await page.request.get(
      `/api/trpc/${date ? "journal.getByDate" : "pages.getById"}`,
      {
        headers: workspace ? { "x-workspace-id": workspace } : {},
        params: { input: JSON.stringify({ json: date ? { date } : { id } }) },
      },
    ),
  );
  return answer.document.documentId;
}

/** What the server saved for the open page, or for one day in the journal. */
export async function savedBlocks(
  page: Page,
  date?: string,
): Promise<readonly DocumentBlock[]> {
  const documentId = await documentOf(page, date);
  const { note } = await openDocument(page.request, documentId);
  const blocks = note.blocks();
  note.destroy();
  return blocks;
}

/** The IDs of saved blocks in reading order. Links to a block use them. */
export async function savedIds(page: Page, date?: string): Promise<string[]> {
  const idsOf = (blocks: readonly DocumentBlock[]): string[] =>
    blocks.flatMap(({ children = [], id }) => [id, ...idsOf(children)]);
  return idsOf(await savedBlocks(page, date));
}

/** Replace a document with these blocks, before or while somebody reads it. */
export function saveBlocks(
  page: Page,
  documentId: string,
  blocks: readonly DocumentBlock[],
) {
  return writeToDocument(page.request, documentId, (old) => [
    ...blocks.map((block, index) => ({
      afterId: blocks[index - 1]?.id ?? null,
      block,
      parentId: null,
      type: "insert" as const,
    })),
    ...old.map(({ id }) => ({ id, type: "remove" as const })),
  ]);
}

/** A block for a note that a test starts with. */
export function block(
  type: DocumentBlock["type"],
  content?: unknown,
  more: { children?: DocumentBlock[]; id?: string; props?: object } = {},
): DocumentBlock {
  return parseBlock({ content, id: randomUUID(), type, ...more });
}

/**
 * What a mention, card or embed in a note points to: another note by its
 * document, or an address outside Journl.
 */
export function pointsTo(
  target: { blockId?: string; documentId: string } | { url: string },
): ReferenceProps {
  return {
    blockId: "",
    documentId: "",
    label: "",
    resolutionToken: "",
    targetKind: "documentId" in target ? "document" : "external",
    url: "",
    version: 1,
    ...target,
  };
}

/** A mention between the words of a line. */
export const mention = (target: Parameters<typeof pointsTo>[0]) => ({
  props: pointsTo(target),
  type: "contentReference" as const,
});

/** Words between the mentions of a line. */
export const words = (text: string, styles: { bold?: boolean } = {}) => ({
  styles,
  text,
  type: "text" as const,
});

/** Add a page to the workspace that the reader starts in. */
export async function createNote(page: Page, title = "") {
  const seeded: string[] = Object.values(browserFixture.workspaces);
  const workspaces: { id: string }[] = await answerOf(
    await page.request.get("/api/trpc/workspace.list"),
  );
  const workspace = workspaces.find(({ id }) => seeded.includes(id));
  if (!workspace) throw new Error("The reader has no workspace to start in");
  const { page: created } = await answerOf(
    await page.request.post("/api/trpc/tree.createPage", {
      data: { json: { destination: { parent_node_id: null }, title } },
      headers: { "x-workspace-id": workspace.id },
    }),
  );
  return {
    documentId: String(created.document_id),
    url: `/w/${workspace.id}/pages/${created.id}`,
  };
}

/** Open a new page that already has these blocks, and return its editor. */
export async function openNote(page: Page, blocks: readonly DocumentBlock[]) {
  const { documentId, url } = await createNote(page);
  if (blocks.length) await saveBlocks(page, documentId, blocks);
  await page.goto(url);
  const editor = pageEditor(page);
  await expect(editor).toBeEditable();
  return editor;
}
