import {
  type DocumentReceipt,
  type DocumentUpdate,
  type DocumentWrite,
  decodeBytes,
  encodeBytes,
} from "@acme/better-editor/collaboration/document-transport";
import {
  type MadeEdit,
  saveEdit,
} from "@acme/better-editor/collaboration/save-edit";
import { documentVersion } from "@acme/better-editor/collaboration/wire";
import { snapshotOf } from "@acme/better-editor/engine/check-write";
import { toNextJsHandler } from "@acme/better-editor/next-js";
import { journlDocument } from "@acme/document/definition";
import { editorServer } from "~/documents/editor-server";

const url = "https://journl.example/api/editor";

/** What `/api/editor` answers to a tab when trying again can't help. */
class RefusedError extends Error {
  constructor(readonly status: number) {
    super(`/api/editor answered with ${status}`);
  }
}

/**
 * What a browser tab of this person asks the editor server, over the same
 * requests.
 *
 * @param options.isSignedIn - The live connection asks for this again before it
 *   sends anything new.
 */
export function editorRequests(
  userId: string,
  {
    afterResponse,
    isSignedIn = async () => true,
    version = documentVersion(journlDocument),
  }: {
    afterResponse?(task: () => Promise<void>): void;
    isSignedIn?(): Promise<boolean>;
    version?: string;
  } = {},
) {
  const { GET, POST } = toNextJsHandler(editorServer, {
    createContext: async () =>
      (await isSignedIn())
        ? { afterResponse, userId }
        : new Response(null, { status: 401 }),
  });
  async function post(action: string, body: object) {
    const response = await POST(
      new Request(`${url}/${action}`, {
        body: JSON.stringify({ ...body, version }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      }),
    );
    if (!response.ok) throw new RefusedError(response.status);
    return response.json();
  }
  const save = (write: DocumentWrite): Promise<DocumentReceipt> =>
    post("save", write);
  return {
    follow: (documentIds: string[], signal: AbortSignal) =>
      GET(
        new Request(
          `${url}/changes?${new URLSearchParams(documentIds.map((id) => ["document", id]))}`,
          { signal },
        ),
      ),
    /** @param state - What the tab has, or nothing. */
    read: (documentId: string, state?: string): Promise<DocumentUpdate> =>
      post("read", { documentId, known: knownOf(state) }),
    save,
    /**
     * Save an edit, and repeat it if somebody changed the same thing.
     *
     * @param saved - The newest copy that the tab knows.
     */
    saveEdit: (documentId: string, edit: MadeEdit, saved = edit.base) =>
      saveEdit({
        commit: save,
        definition: journlDocument,
        documentId,
        edit,
        saved,
      }),
  };
}

/** What a tab has, as it sends it. `AAA=` is an update without anything in it. */
export const knownOf = (state = "AAA=") =>
  encodeBytes(snapshotOf(decodeBytes(state)));
