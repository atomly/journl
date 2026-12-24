import { createDocumentServer } from "../collaboration/document-server";
import { createDocumentSnapshot } from "../collaboration/document-snapshot";
import {
  DocumentError,
  type DocumentListener,
  type DocumentTransport,
} from "../collaboration/document-transport";
import { parseBlock, testDocument } from "./contract";
import { createMemoryAdapter } from "./memory-adapter";

/** One saved document, and browsers with a connection that can fail. */
export function connectDocument(...ids: string[]) {
  const documentId = "note";
  const snapshot = createDocumentSnapshot({
    blocks: ids.map((id) => parseBlock({ content: id, id, type: "paragraph" })),
    definition: testDocument,
    documentId,
  });
  const { adapter, changes } =
    createMemoryAdapter<typeof testDocument>(snapshot);
  const server = createDocumentServer({ adapter, definition: testDocument });
  const listeners = new Set<DocumentListener>();

  /** A connection of one browser. */
  function connect(latency = 0) {
    const network = {
      /** Requests of each kind that arrived. */
      commits: 0,
      /** The next answers are lost after the server saved. */
      loseAnswers: 0,
      online: true,
      reads: 0,
      refuse: undefined as "refused" | "missing" | "outdated" | undefined,
    };
    const own = new Set<DocumentListener>();
    const travel = async () => {
      if (latency) await new Promise((done) => setTimeout(done, latency));
      if (!network.online) throw new TypeError("Failed to fetch");
    };
    const transport: DocumentTransport = {
      async commit(write) {
        await travel();
        network.commits++;
        if (network.refuse) throw new DocumentError(network.refuse);
        const before = changes.length;
        const receipt = await server.commit(write);
        const change = changes[before];
        if (change) {
          const { revision } = change.stored;
          for (const listener of [...listeners])
            listener.update({ documentId, revision, update: change.update });
        }
        await travel();
        if (network.loseAnswers) {
          network.loseAnswers--;
          throw new TypeError("Failed to fetch");
        }
        return receipt;
      },
      async read(id, stateVector) {
        await travel();
        network.reads++;
        if (network.refuse) throw new DocumentError(network.refuse);
        return server.read(id, stateVector);
      },
      subscribe(_id, listener) {
        const mine: DocumentListener = {
          connected: (connected) => listener.connected(connected),
          update(update) {
            if (network.online) listener.update(update);
          },
        };
        listeners.add(mine);
        own.add(mine);
        listener.connected(network.online);
        void adapter.load(documentId).then(({ revision }) => {
          if (listeners.has(mine)) mine.update({ documentId, revision });
        });
        return () => {
          listeners.delete(mine);
          own.delete(mine);
        };
      },
    };
    return {
      /** Only the live connection drops. Requests still work. */
      drop() {
        for (const listener of own) listener.connected(false);
      },
      network,
      /** The connection is back, and tells what was missed. */
      async reconnect() {
        network.online = true;
        const { revision } = await adapter.load(documentId);
        for (const listener of [...listeners]) {
          listener.connected(true);
          listener.update({ documentId, revision });
        }
      },
      transport,
    };
  }
  return { changes, connect, server, snapshot };
}
