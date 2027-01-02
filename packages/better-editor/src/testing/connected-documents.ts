import { createDocumentSnapshot } from "../collaboration/document-snapshot";
import {
  DocumentError,
  type DocumentListener,
  type DocumentTransport,
} from "../collaboration/document-transport";
import { readSaved } from "../collaboration/wire";
import { parseBlock, testDocument } from "./contract";
import { createMemoryDocuments } from "./memory-documents";

/** One saved document, and browsers with a connection that can fail. */
export function connectDocument(...ids: string[]) {
  const documentId = "note";
  const snapshot = createDocumentSnapshot({
    blocks: ids.map((id) => parseBlock({ content: id, id, type: "paragraph" })),
    definition: testDocument,
    documentId,
  });
  const listeners = new Set<DocumentListener>();
  const { changes, documents: server } = createMemoryDocuments(
    {
      broker: {
        async publish(message) {
          const saved = readSaved(message);
          if (!saved) return;
          const { revision, update } = saved;
          for (const listener of [...listeners])
            listener.update({ revision, update });
        },
        subscribe: async () => {},
      },
      definition: testDocument,
    },
    snapshot,
  );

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
        const receipt = await server.commit(write);
        await travel();
        if (network.loseAnswers) {
          network.loseAnswers--;
          throw new TypeError("Failed to fetch");
        }
        return receipt;
      },
      async read(id, known) {
        await travel();
        network.reads++;
        if (network.refuse) throw new DocumentError(network.refuse);
        return server.read(id, known);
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
        void server.load(documentId).then(({ revision }) => {
          if (listeners.has(mine)) mine.update({ revision });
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
        const { revision } = await server.load(documentId);
        for (const listener of [...listeners]) {
          listener.connected(true);
          listener.update({ revision });
        }
      },
      transport,
    };
  }
  return { changes, connect, server, snapshot };
}
