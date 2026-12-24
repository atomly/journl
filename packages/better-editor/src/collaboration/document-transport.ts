import { encodeStateVectorFromUpdate } from "yjs";
import { z } from "zod/v4";

/**
 * A saved copy of one document. Send it to the browser with the rest of a page
 * and store it as it is. `state` is BetterEditor's own format.
 */
export type DocumentSnapshot = {
  documentId: string;
  /** Goes up by one with every saved write. Zero for a new document. */
  revision: number;
  state: string;
};

/** One batch of edits. People and agents send the same thing. */
export type DocumentWrite = {
  /** Chosen by the writer. An ID is saved once, however often it arrives. */
  id: string;
  documentId: string;
  /** Saved revision that the edits were made on. */
  base: number;
  /** What the writer has, so that the answer holds only the rest. */
  stateVector: string;
  update: string;
  /**
   * The saved copy at `base`. Leave it out at first, and send the same write
   * again with it when the receipt says `saved: false`.
   */
  baseState?: string;
  /** The part of `update` that an earlier write already saved. */
  resumes?: string;
};

export type DocumentUpdate = {
  documentId: string;
  /** Latest saved revision. */
  revision: number;
  /** What the reader is missing. Absent if that is nothing, or too large to push. */
  update?: string;
};

export type DocumentReceipt = {
  /**
   * False if blocks were moved, removed or retyped since `base`, and merging
   * needs the version the edits were made on. Nothing was stored. Send the
   * same write again with `baseState`.
   */
  saved: boolean;
  /**
   * What the writer is missing. When `saved` is true and there is no `update`,
   * the saved document is `base` plus exactly this write.
   */
  latest: DocumentUpdate;
};

/** Follows one document. */
export type DocumentListener = {
  /**
   * The connection opened or dropped. Unsent edits are tried again when it
   * opens. After it drops, the document is read once, which shows whether it
   * still exists.
   */
  connected(connected: boolean): void;
  /**
   * Somebody saved. Also call this with the latest revision after each
   * connection, so that nothing saved in the meantime is missed.
   *
   * `update` is the change since the revision before. Leave it out if it is
   * large, and the document reads it.
   */
  update(update: DocumentUpdate): void;
};

/**
 * How a browser reaches the server. Throw a `DocumentError` if trying again
 * cannot help. Anything else that is thrown is tried again later.
 */
export type DocumentTransport = {
  /**
   * What the reader is missing.
   *
   * @param stateVector - What it has.
   */
  read(documentId: string, stateVector: string): Promise<DocumentUpdate>;
  commit(write: DocumentWrite): Promise<DocumentReceipt>;
  /** @returns A function that stops following. */
  subscribe?(documentId: string, listener: DocumentListener): () => void;
};

/**
 * Trying again cannot help.
 *
 * - `missing`: the document does not exist, or this person may not edit it. The
 *   two look the same on purpose.
 * - `refused`: this can never be saved or read, for example because it is
 *   damaged. Nothing was changed.
 * - `outdated`: this copy of the application is too old. Reload it.
 */
export class DocumentError extends Error {
  constructor(
    readonly reason: "missing" | "refused" | "outdated",
    options?: ErrorOptions,
  ) {
    super(`The document could not be read or saved: ${reason}.`, options);
    this.name = "DocumentError";
  }
}

export const encodeBytes = (bytes: Uint8Array) =>
  z.util.uint8ArrayToBase64(bytes);

/** @throws If the text is not base64. */
export const decodeBytes = (text: string) => z.util.base64ToUint8Array(text);

const stateVectors = new WeakMap<DocumentSnapshot, string>();

/** What someone who has exactly this copy has. */
export function stateVectorOf(snapshot: DocumentSnapshot) {
  let vector = stateVectors.get(snapshot);
  if (vector === undefined) {
    vector = encodeBytes(
      encodeStateVectorFromUpdate(decodeBytes(snapshot.state)),
    );
    stateVectors.set(snapshot, vector);
  }
  return vector;
}
