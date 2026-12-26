import type { DocumentDefinition } from "../spec/types";
import {
  type AccountDocuments,
  createAccountDocuments,
  type OpenDocuments,
} from "./account-documents";
import { httpTransport } from "./http-transport";
import { indexedDbStorage } from "./indexed-db-storage";
import { createEventStream } from "./sse";
import { documentVersion, zEnvelope } from "./wire";

export type DocumentClientOptions<D extends DocumentDefinition> = {
  definition: D;
  /** Where the handlers of the document server answer. */
  url: string;
  /**
   * Sends the requests, for example to add a header or to look at the answers.
   * After a 401 the edits stay on the device, until the account is back.
   */
  fetch?: typeof globalThis.fetch;
};

/** Opens what the hooks need, and an application does not. */
export const openDocuments = Symbol("open documents");

/** Connects one browser tab to a document server. */
export type DocumentClient<D extends DocumentDefinition> = {
  readonly definition: D;
  /** What the server compares, see `DocumentServer.version`. */
  readonly version: string;
  /**
   * The documents of the signed-in account. In a browser, it is the same
   * object for the same account until the page reloads.
   */
  for(account: string): AccountDocuments;
  readonly [openDocuments]: (account: string) => OpenDocuments<D>;
};

/**
 * Connect a browser to the documents on a server. Create one for the whole
 * application, and use it in React with `createDocumentHooks`.
 *
 * @example
 * ```ts
 * export const documentClient = createDocumentClient({
 *   definition,
 *   url: "/api/documents",
 * });
 * ```
 */
export function createDocumentClient<const D extends DocumentDefinition>({
  definition,
  // Read it late, so that a test or a tool can replace it.
  fetch = (...request) => globalThis.fetch(...request),
  url,
}: DocumentClientOptions<D>): DocumentClient<D> {
  const version = documentVersion(definition);
  const byAccount = new Map<string, OpenDocuments<D>>();

  /** All open documents in a tab share one connection. */
  const subscribe = createEventStream<Record<string, unknown>>({
    decode(data) {
      const { data: event } = zEnvelope.safeParse(JSON.parse(data));
      return event && { documentId: event.documentId, event };
    },
    url(documentIds) {
      const params = new URLSearchParams();
      for (const id of documentIds) params.append("document", id);
      return `${url}/events?${params}`;
    },
  });

  const create = (account: string) =>
    createAccountDocuments({
      definition,
      server: httpTransport({ account, fetch, url, version }),
      storage: indexedDbStorage(account),
      subscribe,
    });

  function open(account: string) {
    // A server renders for many people. It must not remember any of them.
    if (typeof window === "undefined") return create(account);
    let documents = byAccount.get(account);
    if (!documents) {
      documents = create(account);
      byAccount.set(account, documents);
    }
    return documents;
  }

  return { definition, for: open, [openDocuments]: open, version };
}
