import { randomUUID } from "node:crypto";
import {
  createDocumentServer,
  type DocumentAdapter,
} from "@acme/better-editor/collaboration/document-server";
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
} from "~/testing/browser/late";
import { documentProtocol } from "~/documents/protocol";
import { browserFixture } from "./data";
import { documentApi } from "./fixtures";
import { pageEditor } from "./writing";

/** What a reader without anything has. */
const NOTHING = "AA==";

async function answerOf(response: APIResponse) {
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()).result.data.json;
}

/** What a browser says about itself when it saves. */
async function callerOf(request: APIRequestContext) {
  const session = await request.get("/api/auth/get-session");
  return {
    account: (await session.json()).user.id,
    protocol: documentProtocol,
  };
}

/** Rename a page without a browser, like another device. */
export async function renameNote(
  page: Page,
  note: { documentId: string },
  titles: { replaces: string; title: string },
) {
  const { saved } = await answerOf(
    await page.request.post(documentApi.rename, {
      data: {
        json: {
          ...(await callerOf(page.request)),
          documentId: note.documentId,
          id: randomUUID(),
          ...titles,
        },
      },
    }),
  );
  expect(saved).toBe(true);
}

/**
 * A document as another device sees it: read and saved over the network, with
 * the same requests that a browser sends.
 */
async function openDocument(request: APIRequestContext, documentId: string) {
  const caller = { ...(await callerOf(request)), documentId };
  const opened = await answerOf(
    await request.get(documentApi.read, {
      params: {
        input: JSON.stringify({ json: { ...caller, stateVector: NOTHING } }),
      },
    }),
  );
  const stored = {
    documentId,
    revision: opened.revision,
    state: opened.update,
    structureRevision: 0,
  };
  const saved = { revision: opened.revision };
  const adapter: DocumentAdapter<typeof journlDocument> = {
    load: async () => stored,
    transaction: (_, run) =>
      run({
        hasWrite: async () => false,
        load: async () => stored,
        async save({ update }, id) {
          const receipt = await answerOf(
            await request.post(documentApi.save, {
              data: {
                json: {
                  ...caller,
                  base: stored.revision,
                  baseState: stored.state,
                  id,
                  stateVector: NOTHING,
                  update,
                },
              },
            }),
          );
          expect(receipt.saved).toBe(true);
          saved.revision = receipt.latest.revision;
        },
      }),
  };
  const documents = createDocumentServer({
    adapter,
    definition: journlDocument,
  });
  return { draft: await documents.open(documentId), saved };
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
  const { draft, saved } = await openDocument(request, documentId);
  const { changed } = await draft.save(edit(draft.blocks), { id });
  if (!changed) throw new Error("The edit changes nothing");
  return saved;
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
  return (await openDocument(page.request, documentId)).draft.blocks;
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
export const words = (
  text: string,
  styles: { bold?: boolean; strike?: boolean } = {},
) => ({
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
