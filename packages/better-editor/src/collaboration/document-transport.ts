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

/** One batch of edits. It is saved once, however often it arrives. */
export type DocumentWrite = {
  documentId: string;
  /** What the writer has, without these edits. See `snapshotOf`. */
  known: string;
  update: string;
};

export type DocumentUpdate = {
  /** Latest saved revision. */
  revision: number;
  /** What the reader is missing. Absent if that is nothing, or too large to push. */
  update?: string;
};

export type DocumentReceipt = {
  /**
   * False if somebody else changed the same thing. Nothing was stored. Repeat
   * the edits on top of `latest`, and send that.
   */
  saved: boolean;
  /**
   * What the writer is missing. Without an `update`, that is nothing: the saved
   * document is what it had, with this write.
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
   * @param known - What it has. See `snapshotOf`.
   */
  read(documentId: string, known: string): Promise<DocumentUpdate>;
  commit(write: DocumentWrite): Promise<DocumentReceipt>;
  /** @returns A function that stops following. */
  subscribe?(documentId: string, listener: DocumentListener): () => void;
};

const STATUS = { missing: 404, outdated: 426, refused: 422 };

/**
 * Trying again cannot help.
 *
 * - `missing`: the document does not exist, or this request may not edit it. The
 *   two look the same on purpose.
 * - `refused`: this can never be saved or read, for example because it is
 *   damaged. Nothing was changed.
 * - `outdated`: this copy of the application is too old. Reload it.
 */
export class DocumentError extends Error {
  /** As in HTTP. */
  readonly status: number;
  constructor(
    readonly reason: "missing" | "refused" | "outdated",
    options?: ErrorOptions,
  ) {
    super(`The document could not be read or saved: ${reason}.`, options);
    this.name = "DocumentError";
    this.status = STATUS[reason];
  }
}

export const encodeBytes = (bytes: Uint8Array) =>
  z.util.uint8ArrayToBase64(bytes);

/** @throws If the text is not base64. */
export const decodeBytes = (text: string) => z.util.base64ToUint8Array(text);
