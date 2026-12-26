import type { DocumentDefinition } from "../spec/types";
import { validateProps } from "../spec/validate";
import {
  type CollaborativeDocument,
  createCollaborativeDocument,
  editsStateOf,
  sendUnsentEdits,
} from "./collaborative-document";
import { type DocumentEvent, documentSaved } from "./document-event";
import type {
  DocumentError,
  DocumentSnapshot,
  DocumentTransport,
} from "./document-transport";
import type { EditStorage } from "./edit-storage";
import type { HttpTransport } from "./http-transport";
import { type SaveState, watchSaves } from "./save-state";
import type { createEventStream } from "./sse";

/** The device may never answer. Signing out must still be possible. */
const MAX_COUNT_MS = 1000;

/** What one account wrote in this tab, and kept on this device. */
export type AccountDocuments = {
  /**
   * Hear when a document was saved, here or in another tab or device. Only
   * documents that are or were open here are heard.
   *
   * @returns A function that stops listening.
   */
  onSaved(listener: (documentId: string) => void): () => void;
  /** Whether `forget` would lose something, also of other tabs. */
  hasUnsaved(): Promise<boolean>;
  /**
   * Delete what waits on this device. Call it when someone signs out, and not
   * when a session expires. They can then still save it later.
   */
  forget(): Promise<void>;
};

/** The same with what the React hooks need. */
export type OpenDocuments<D extends DocumentDefinition> = AccountDocuments & {
  /** Edit a saved document. See `createCollaborativeDocument`. */
  open(snapshot: DocumentSnapshot): CollaborativeDocument<D>;
  /**
   * Hear what happens to a document. Edits of this tab are heard as soon as
   * they are saved.
   *
   * @returns A function that stops listening.
   */
  on<Data>(
    event: DocumentEvent<Data>,
    documentId: string,
    listener: (data: Data) => void,
  ): () => void;
  /** One answer for all its documents. */
  saveState(): SaveState;
  /** @returns A function that stops listening. */
  onSaveState(listener: () => void): () => void;
  /** Why nothing typed in a document can be saved. */
  stoppedBy(documentId: string): DocumentError["reason"] | undefined;
  /**
   * A document is on the screen. A problem with it leads back to `href`.
   *
   * @returns Call it when it closes.
   */
  show(documentId: string, href: string): () => void;
  /** Send what closed tabs left, even if nobody opens those documents again. */
  sendLeft(): void;
};

export function createAccountDocuments<const D extends DocumentDefinition>({
  definition,
  server,
  storage,
  subscribe,
}: {
  definition: D;
  server: HttpTransport;
  storage: EditStorage;
  subscribe: ReturnType<typeof createEventStream<Record<string, unknown>>>;
}): OpenDocuments<D> {
  const saves = watchSaves(storage);
  const savedListeners = new Set<(documentId: string) => void>();
  /** Who listens to the events of this tab's own saves, by document. */
  const followers = new Map<string, Set<(event: object) => void>>();
  /** The latest revision that anyone here heard of. */
  const revisions = new Map<string, number>();

  function heard(documentId: string, revision: number, isNew: boolean) {
    const known = revisions.get(documentId);
    if (known !== undefined && known >= revision) return;
    revisions.set(documentId, revision);
    if (isNew || known !== undefined)
      for (const listener of [...savedListeners]) listener(documentId);
  }

  const transport: DocumentTransport = {
    async commit(write) {
      const receipt = await server.commit(write);
      if (receipt.saved) {
        const { documentId } = write;
        const { revision } = receipt.latest;
        heard(documentId, revision, true);
        // The event about it can arrive later, or not at all.
        for (const listener of [...(followers.get(documentId) ?? [])])
          listener({ revision, type: documentSaved.type });
      }
      return receipt;
    },
    read: server.read,
    subscribe(documentId, { connected, update }) {
      return subscribe(documentId, {
        connection: connected,
        event(event) {
          tell(documentSaved, event, (latest) => {
            // The first one only says what is saved already.
            heard(documentId, latest.revision, false);
            update(latest);
          });
        },
      });
    },
  };

  return {
    async forget() {
      // Nothing is kept when the browser has no IndexedDB.
      await storage.clear().catch(() => {});
    },
    async hasUnsaved() {
      if (editsStateOf(storage).unsaved) return true;
      const kept = await Promise.race([
        storage.count().catch(() => 0),
        new Promise<number>((resolve) => setTimeout(resolve, MAX_COUNT_MS, 0)),
      ]);
      return kept > 0;
    },
    on(event, documentId, listener) {
      const receive = (value: object) => tell(event, value, listener);
      const listeners = followers.get(documentId) ?? new Set();
      followers.set(documentId, listeners.add(receive));
      const stop = subscribe(documentId, {
        connection() {},
        event: receive,
      });
      return () => {
        stop();
        listeners.delete(receive);
        if (!listeners.size) followers.delete(documentId);
      };
    },
    onSaved(listener) {
      savedListeners.add(listener);
      return () => void savedListeners.delete(listener);
    },
    onSaveState: saves.subscribe,
    open: (snapshot) =>
      createCollaborativeDocument({ definition, snapshot, storage, transport }),
    saveState: saves.read,
    sendLeft: () => void sendUnsentEdits({ definition, storage, transport }),
    show: saves.show,
    stoppedBy(documentId) {
      const { error } = editsStateOf(storage);
      if (!error || error.kind === "unreachable") return;
      // An outdated tab can save no document at all.
      if (error.kind === "outdated" || error.documentId === documentId)
        return error.kind;
    },
  };
}

/** Pass a value on if it is this event. A newer server can send others. */
function tell<Data>(
  event: DocumentEvent<Data>,
  value: object,
  listener: (data: Data) => void,
) {
  if (!("type" in value) || value.type !== event.type) return;
  let data: Data;
  try {
    data = validateProps(event.data, value, event.type);
  } catch {
    return;
  }
  listener(data);
}
